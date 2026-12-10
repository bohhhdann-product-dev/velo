import { randomUUID } from 'node:crypto'
import type postgres from 'postgres'
import { getDb } from '../../utils/db'
import { assetIsUsed, assertMediaQuota, fail, lockOwner, ownedAsset, rollbackFiles } from '../media'
import { getStorage } from '../storage'
import { persistGeneratedMedia } from '../generated-media'
import { downloadProviderOutput } from '../provider-download'
import { assertProviderSpendingAllowed } from '../billing'
import { assertGenerationPolicy } from '../generation/account-policy'
import { ProviderFailure } from '../generation/provider'
import { audioConfig, seedAudioProvider, type SoundtrackOutput, type SoundtrackProvider } from './provider'
import { prepareAudioVideo } from './delivery'
import { replaceSoundtrack } from './ffmpeg'
import { signedAudioReferenceUrls, type VoiceReference } from './voices'
import { ownedAudioTake, settleAudioTokens } from './service'
import { assertGenerationIdentity, inheritRealCharacterProvenance } from '../character-identity'
interface Claim {
  id: string; owner_id: string; take_id: string; status: string; provider_model: string; script: string;
  source_asset_id: string; voice_references: VoiceReference[]; source_revision: number;
  provider_response: SoundtrackOutput | null; lease_token: string; submitted_at: Date | null
}
async function claimAudioWork(): Promise<Claim | null> {
  return getDb().begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(8642102030)`
    await tx`UPDATE take_audio_fixes SET status = 'unknown', error_code = 'audio_submission_unknown', lease_token = NULL, lease_until = NULL
      WHERE status = 'submitting' AND lease_until < now()`
    await tx`UPDATE take_audio_fixes SET status = 'queued', lease_token = NULL, lease_until = NULL WHERE status = 'preparing' AND lease_until < now()`
    const [row] = await tx`SELECT * FROM take_audio_fixes WHERE status IN ('queued','ingesting') AND next_attempt_at <= now()
      AND (lease_until IS NULL OR lease_until < now()) AND (status <> 'queued' OR (${audioConfig().enabled} AND
        (SELECT count(*) FROM take_audio_fixes WHERE status IN ('preparing','submitting')) < 3))
      ORDER BY CASE WHEN status = 'ingesting' THEN 0 ELSE 1 END, created_at LIMIT 1 FOR UPDATE SKIP LOCKED`
    if (!row) return null
    const lease = randomUUID()
    await tx`UPDATE take_audio_fixes SET lease_token = ${lease}, lease_until = now() + interval '5 minutes',
      status = ${row.status === 'queued' ? 'preparing' : row.status}, updated_at = now() WHERE id = ${row.id}`
    return { ...row, lease_token: lease } as Claim
  }) as Promise<Claim | null>
}
async function finishFailure(claim: Claim, status: 'failed' | 'unknown', code: string) {
  await getDb().begin(async tx => {
    await lockOwner(tx, claim.owner_id)
    const rows = await tx`UPDATE take_audio_fixes SET status = ${status}, error_code = ${code}, lease_token = NULL, lease_until = NULL,
      reserved_bytes = CASE WHEN ${status} = 'failed' THEN 0 ELSE reserved_bytes END, updated_at = now()
      WHERE id = ${claim.id} AND lease_token = ${claim.lease_token} RETURNING id`
    if (rows.length && status === 'failed') await settleAudioTokens(tx, claim.owner_id, claim.id, 'release')
  })
}
export interface AudioWorkerDependencies {
  provider?: SoundtrackProvider
  video?: typeof prepareAudioVideo
  download?: typeof downloadProviderOutput
  mix?: typeof replaceSoundtrack
}
/** A durable submission marker is committed before the paid POST. Unknown submissions are never retried. */
export async function runAudioWorkerOnce(deps: AudioWorkerDependencies = {}) {
  const claim = await claimAudioWork()
  if (!claim) return false
  let submitted = false
  let preparedVideo: Awaited<ReturnType<typeof prepareAudioVideo>> | undefined
  try {
    if (claim.status === 'queued') {
      const initialTake = await ownedAudioTake(getDb(), claim.owner_id, claim.take_id)
      await assertGenerationIdentity(getDb(), claim.owner_id, { ...initialTake.manifest, voiceReferences: claim.voice_references }, claim.source_asset_id)
      preparedVideo = await (deps.video ?? prepareAudioVideo)(claim.owner_id, claim.source_asset_id)
      const voiceUrls = await signedAudioReferenceUrls(claim.owner_id, claim.voice_references)
      const marked = await getDb().begin(async tx => {
        await lockOwner(tx, claim.owner_id)
        const take = await ownedAudioTake(tx, claim.owner_id, claim.take_id)
        await assertProviderSpendingAllowed(tx, claim.owner_id)
        await assertGenerationPolicy(tx, claim.owner_id, take.manifest.draft.modelId)
        await assertGenerationIdentity(tx, claim.owner_id, { ...take.manifest, voiceReferences: claim.voice_references }, claim.source_asset_id)
        await assertMediaQuota(tx, claim.owner_id, 0, 0)
        const rows = await tx`UPDATE take_audio_fixes SET status = 'submitting', submitted_at = now(), updated_at = now()
          WHERE id = ${claim.id} AND lease_token = ${claim.lease_token} AND status = 'preparing' RETURNING id`
        return rows.length > 0
      })
      if (!marked) return true
      submitted = true
      const output = await (deps.provider ?? seedAudioProvider()).create({ model: claim.provider_model, script: claim.script, videoUrl: preparedVideo.url, voiceUrls })
      await getDb()`UPDATE take_audio_fixes SET status = 'ingesting', provider_response = ${getDb().json(output as unknown as postgres.JSONValue)},
        lease_token = NULL, lease_until = NULL, updated_at = now() WHERE id = ${claim.id} AND lease_token = ${claim.lease_token}`
      return true
    }
    if (!claim.provider_response) throw new Error('audio_missing_response')
    const source = await ownedAsset(getDb(), claim.owner_id, claim.source_asset_id)
    const audio = await (deps.download ?? downloadProviderOutput)(claim.provider_response.url, 128 * 1024 * 1024, 'modelark')
    const mixed = await (deps.mix ?? replaceSoundtrack)(await getStorage().get(source.source_key), audio)
    const preview = source.preview_key ? { bytes: await getStorage().get(source.preview_key),
      mimeType: source.preview_mime_type as 'image/png' | 'image/jpeg' | 'image/webp',
      extension: source.preview_key.split('.').at(-1) as 'png' | 'jpg' | 'webp' } : null
    const written: string[] = []
    try {
      await getDb().begin(async tx => {
        await lockOwner(tx, claim.owner_id)
        const [current] = await tx`SELECT id FROM take_audio_fixes WHERE id = ${claim.id} AND lease_token = ${claim.lease_token} AND status = 'ingesting' FOR UPDATE`
        if (!current) return
        await tx`UPDATE take_audio_fixes SET reserved_bytes = 0 WHERE id = ${claim.id}`
        const asset = await persistGeneratedMedia(tx, claim.owner_id, 'Video with improved audio', { kind: 'generated_video', source: mixed.bytes,
          mimeType: 'video/mp4', extension: 'mp4', width: mixed.width, height: mixed.height, preview }, written)
        await inheritRealCharacterProvenance(tx, claim.owner_id, asset.id, [claim.source_asset_id])
        await tx`UPDATE take_audio_fixes SET status = 'done', output_asset_id = ${asset.id},
          lease_token = NULL, lease_until = NULL, error_code = NULL, updated_at = now() WHERE id = ${claim.id}`
        // A user selecting an earlier version during processing keeps that selection.
        const selected = await tx`UPDATE take_audio_sources SET active_fix_id = ${claim.id}, revision = revision + 1
          WHERE take_id = ${claim.take_id} AND revision = ${claim.source_revision}
          AND EXISTS (SELECT 1 FROM generation_takes t JOIN generations g ON g.id = t.generation_id
            JOIN app_users u ON u.id = g.owner_id WHERE t.id = ${claim.take_id} AND g.deleted_at IS NULL
            AND u.blocked_at IS NULL AND (g.draft->>'modelId' <> 'h3-eros-max' OR u.nsfw_enabled)) RETURNING take_id`
        if (selected.length) await tx`UPDATE generation_takes SET output_asset_id = ${asset.id}, updated_at = now() WHERE id = ${claim.take_id}`
        await settleAudioTokens(tx, claim.owner_id, claim.id, 'spend')
        if (!await assetIsUsed(tx, claim.owner_id, asset.id)) await tx`UPDATE assets SET deleted_at = now() WHERE id = ${asset.id}`
      })
    } catch (error) { await rollbackFiles(claim.owner_id, written); throw error }
  } catch (error) {
    if (claim.status === 'ingesting') {
      const expired = claim.submitted_at && Date.now() - new Date(claim.submitted_at).getTime() > 23 * 3600_000
      if (expired) await finishFailure(claim, 'failed', 'audio_result_expired')
      else await getDb()`UPDATE take_audio_fixes SET lease_token = NULL, lease_until = NULL, error_code = 'audio_storage_pending',
        next_attempt_at = now() + interval '30 seconds', updated_at = now() WHERE id = ${claim.id} AND lease_token = ${claim.lease_token}`
    } else if (submitted) {
      const rejected = error instanceof ProviderFailure && error.outcome === 'rejected'
      await finishFailure(claim, rejected ? 'failed' : 'unknown', rejected ? error.code : 'audio_submission_unknown')
    } else {
      const code = error && typeof error === 'object' && 'data' in error ? (error as { data?: { code?: string } }).data?.code : null
      await finishFailure(claim, 'failed', code ?? 'audio_preparation_failed')
    }
  }
  finally { await preparedVideo?.dispose() }
  return true
}
