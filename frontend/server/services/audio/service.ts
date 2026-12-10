import { createHash, randomUUID } from 'node:crypto'
import type postgres from 'postgres'
import { z } from 'zod'
import { getDb } from '../../utils/db'
import { fail, ASSET_ID, assetUrl, ownedAsset, lockOwner, assertMediaQuota, type Db } from '../media'
import { getStorage } from '../storage'
import { assertAccountActive, getAccountPolicy } from '../account-policy'
import { assertGenerationPolicy } from '../generation/account-policy'
import { assertProviderSpendingAllowed, balances, getWallet } from '../billing'
import { generatedMediaReservation } from '../generated-media'
import { audioConfig, audioScriptPrefill, quoteAudio, validateAudioScript, bindAudioVoices } from './provider'
import { audioDeliveryConfigured } from './delivery'
import { inspectVideoBytes, mediaToolsAvailable } from './ffmpeg'
import { currentCharacterVoices, type VoicedManifest } from './voices'
import { AUDIO_SCRIPT_LIMIT, AUDIO_VERSION_LIMIT } from '../../../app/entities/studio/audio'
import { assertGenerationIdentity } from '../character-identity'
export const AUDIO_ACTIVE = ['queued', 'preparing', 'submitting', 'ingesting', 'unknown']
export async function ownedAudioTake(db: Db, ownerId: string, takeId: string) {
  if (!ASSET_ID.test(takeId)) fail(404, 'not_found', 'Video take not found.')
  const [row] = await db`SELECT t.id, t.output_asset_id, g.manifest, s.original_asset_id, s.active_fix_id,
    s.duration_ms, coalesce(s.revision,0) AS audio_revision FROM generation_takes t
    JOIN generations g ON g.id = t.generation_id LEFT JOIN take_audio_sources s ON s.take_id = t.id
    WHERE t.id = ${takeId} AND g.owner_id = ${ownerId} AND g.deleted_at IS NULL AND t.status = 'done' AND g.draft->>'mode' = 'video'`
  if (!row?.output_asset_id) fail(404, 'not_found', 'Choose a finished video take.')
  return row as typeof row & { manifest: VoicedManifest }
}
async function sourceFacts(ownerId: string, row: Awaited<ReturnType<typeof ownedAudioTake>>) {
  const assetId = row.original_asset_id ?? row.output_asset_id
  const asset = await ownedAsset(getDb(), ownerId, assetId)
  if (row.duration_ms) return { assetId: asset.id, durationMs: Number(row.duration_ms) }
  const facts = await inspectVideoBytes(await getStorage().get(asset.source_key))
  if (facts.durationMs < 4000) fail(400, 'audio_too_short', 'Improve audio needs a video at least four seconds long.')
  if (facts.fps < 12 || facts.fps > 60 || facts.width < 300 || facts.height < 300 || facts.width / facts.height < 0.4 || facts.width / facts.height > 2.5
    || facts.width * facts.height < 172800 || facts.width * facts.height > 2086876)
    fail(400, 'audio_video_unsupported', 'Improve audio supports videos from 360p to 1080p with a standard portrait or landscape format.')
  return { assetId: asset.id, durationMs: facts.durationMs }
}
export async function getTakeAudio(ownerId: string, takeId: string) {
  await assertAccountActive(getDb(), ownerId)
  const row = await ownedAudioTake(getDb(), ownerId, takeId)
  const config = audioConfig(), tools = await mediaToolsAvailable()
  const facts = tools ? await sourceFacts(ownerId, row) : null
  const policy = await getAccountPolicy(getDb(), ownerId)
  const fixes = await getDb()`SELECT id, status, script, output_asset_id, error_code, price_tokens, created_at FROM take_audio_fixes
    WHERE take_id = ${takeId} AND owner_id = ${ownerId} AND (status <> 'failed' OR id IN (
      SELECT id FROM take_audio_fixes WHERE take_id = ${takeId} AND owner_id = ${ownerId} AND status = 'failed' ORDER BY created_at DESC, id DESC LIMIT 10
    )) ORDER BY created_at DESC, id DESC`
  const reason = !config.enabled ? 'audio_disabled' : !audioDeliveryConfigured() ? 'audio_delivery_unavailable' : !tools ? 'audio_tools_unavailable' : null
  return { takeId, script: audioScriptPrefill(row.manifest.draft.prompt), enabled: !reason, reason,
    quote: facts ? quoteAudio(facts.durationMs, policy.discountPercent) : null,
    activeFixId: row.active_fix_id as string | null, originalAssetId: (row.original_asset_id ?? row.output_asset_id) as string,
    activeAssetId: row.output_asset_id as string, originalUrl: assetUrl(row.original_asset_id ?? row.output_asset_id, 'source'),
    cast: (await currentCharacterVoices(getDb(), ownerId, row.manifest.references)).map(v => ({ name: v.name, hasVoice: true })),
    fixes: fixes.map(f => ({ id: f.id as string, status: f.status as string, script: f.script as string,
      url: f.output_asset_id ? assetUrl(f.output_asset_id, 'source') : null,
      errorCode: f.error_code as string | null, priceTokens: Number(f.price_tokens), createdAt: new Date(f.created_at).toISOString() })) }
}
function checkedScript(script: unknown, voices: string[] = []) {
  try { return bindAudioVoices(validateAudioScript(script), voices) }
  catch { fail(400, 'invalid_audio_script', `Write an audio script up to ${AUDIO_SCRIPT_LIMIT.toLocaleString('en-US')} characters.`) }
}
const startSchema = z.object({ requestId: z.string().uuid(), script: z.string().min(1).max(20_000),
  expectedPriceTokens: z.number().int().nonnegative(), pricingVersion: z.string().max(100) }).strict()
export async function createAudioFix(ownerId: string, takeId: string, input: unknown) {
  const parsed = startSchema.safeParse(input)
  if (!parsed.success) fail(400, 'invalid_audio_request', 'Review the audio script and price before starting.')
  const value = parsed.data
  // Keep the raw edit as the idempotency input; provider instructions are added exactly once after voices are pinned.
  const script = value.script.trim()
  const fingerprint = createHash('sha256').update(JSON.stringify([takeId, script, value.expectedPriceTokens, value.pricingVersion])).digest('hex')
  const lookup = async (db: Db) => {
    const [row] = await db`SELECT id, fingerprint FROM take_audio_fixes WHERE owner_id = ${ownerId} AND request_id = ${value.requestId}`
    if (row && row.fingerprint !== fingerprint) fail(409, 'mutation_id_reused', 'This request ID already belongs to another audio edit.')
    return row
  }
  await assertAccountActive(getDb(), ownerId)
  await ownedAudioTake(getDb(), ownerId, takeId)
  const replay = await lookup(getDb()); if (replay) return { fixId: replay.id as string }
  checkedScript(script) // A previously accepted request may predate the shorter editor limit.
  const config = audioConfig()
  if (!config.enabled) fail(503, 'audio_disabled', 'Audio generation is not enabled yet.')
  if (!audioDeliveryConfigured()) fail(503, 'audio_delivery_unavailable', 'Private video delivery is not configured yet.')
  const take = await ownedAudioTake(getDb(), ownerId, takeId)
  await assertGenerationIdentity(getDb(), ownerId, take.manifest, take.original_asset_id ?? take.output_asset_id)
  const facts = await sourceFacts(ownerId, take)
  await getWallet(ownerId)
  return getDb().begin(async tx => {
    await lockOwner(tx, ownerId); await assertProviderSpendingAllowed(tx, ownerId)
    const duplicate = await lookup(tx); if (duplicate) return { fixId: duplicate.id as string }
    const current = await ownedAudioTake(tx, ownerId, takeId)
    await assertGenerationPolicy(tx, ownerId, current.manifest.draft.modelId)
    if ((current.original_asset_id ?? current.output_asset_id) !== facts.assetId) fail(409, 'audio_source_changed', 'This video changed. Open Improve audio again.')
    const voices = await currentCharacterVoices(tx, ownerId, current.manifest.references)
    await assertGenerationIdentity(tx, ownerId, { ...current.manifest, voiceReferences: voices }, facts.assetId)
    if (voices.length > 6) fail(400, 'too_many_voices', 'Improve audio supports up to six character voices.')
    const providerScript = checkedScript(script, voices.map(v => v.name))
    const quote = quoteAudio(facts.durationMs, (await getAccountPolicy(tx, ownerId)).discountPercent)
    if (value.expectedPriceTokens !== quote.totalTokens || value.pricingVersion !== quote.version)
      fail(409, 'price_changed', 'The audio price changed. Review the updated quote before starting.')
    const [active] = await tx`SELECT 1 FROM take_audio_fixes WHERE take_id = ${takeId} AND status IN ${tx(AUDIO_ACTIVE)}`
    if (active) fail(409, 'audio_active', 'This take already has an active or unconfirmed audio edit.')
    const [count] = await tx`SELECT count(*)::int AS count FROM take_audio_fixes WHERE take_id = ${takeId} AND status <> 'failed'`
    if (count!.count >= AUDIO_VERSION_LIMIT) fail(429, 'audio_version_limit', `This take already has ${AUDIO_VERSION_LIMIT} improved audio versions. Choose one of its saved versions.`)
    const [ownerCount] = await tx`SELECT count(*)::int AS count FROM take_audio_fixes WHERE owner_id = ${ownerId} AND status IN ${tx(AUDIO_ACTIVE)}`
    if (ownerCount!.count >= 3) fail(429, 'audio_limit', 'Wait for your current audio edits to finish.')
    if ((await balances(tx, ownerId)).availableTokens < quote.totalTokens) fail(402, 'insufficient_tokens', 'Not enough tokens. Add tokens to continue.')
    const reserved = generatedMediaReservation('video')
    await assertMediaQuota(tx, ownerId, reserved)
    await tx`INSERT INTO take_audio_sources(take_id, original_asset_id, duration_ms) VALUES (${takeId}, ${facts.assetId}, ${facts.durationMs}) ON CONFLICT(take_id) DO NOTHING`
    const id = randomUUID()
    await tx`INSERT INTO take_audio_fixes(id,take_id,owner_id,request_id,fingerprint,script,provider_model,source_asset_id,voice_references,duration_ms,status,price_tokens,reserved_bytes,source_revision)
      VALUES (${id},${takeId},${ownerId},${value.requestId},${fingerprint},${providerScript},${config.model},${facts.assetId},${tx.json(voices as unknown as postgres.JSONValue)},${facts.durationMs},'queued',${quote.totalTokens},${reserved},${current.audio_revision})`
    await tx`INSERT INTO token_ledger(id,owner_id,kind,amount,reserved_delta,idempotency_key,label)
      VALUES (${randomUUID()},${ownerId},'reserve',0,${quote.totalTokens},${`audio:${id}:reserve`},'Reserved tokens for audio improvement')`
    return { fixId: id }
  })
}
export async function settleAudioTokens(tx: postgres.TransactionSql, ownerId: string, id: string, outcome: 'spend' | 'release') {
  const [row] = await tx`UPDATE take_audio_fixes SET token_state = ${outcome === 'spend' ? 'spent' : 'released'}
    WHERE id = ${id} AND owner_id = ${ownerId} AND token_state = 'reserved' RETURNING price_tokens`
  if (!row) return
  const price = Number(row.price_tokens)
  await tx`INSERT INTO token_ledger(id,owner_id,kind,amount,reserved_delta,idempotency_key,label)
    VALUES (${randomUUID()},${ownerId},${outcome},${outcome === 'spend' ? -price : 0},${-price},${`audio:${id}:settle`},
    ${outcome === 'spend' ? 'Audio improvement completed' : 'Audio reservation returned'})`
}
export async function selectTakeAudio(ownerId: string, takeId: string, input: unknown) {
  const parsed = z.object({ audioFixId: z.string().uuid().nullable() }).strict().safeParse(input)
  if (!parsed.success) fail(400, 'invalid_audio_version', 'Choose an available audio version.')
  await getDb().begin(async tx => {
    await lockOwner(tx, ownerId); await assertAccountActive(tx, ownerId)
    const current = await ownedAudioTake(tx, ownerId, takeId)
    if (!current.original_asset_id) { if (parsed.data.audioFixId) fail(404, 'not_found', 'Audio version not found.'); return }
    let assetId: string = current.original_asset_id
    if (parsed.data.audioFixId) {
      const [fix] = await tx`SELECT output_asset_id FROM take_audio_fixes WHERE id = ${parsed.data.audioFixId} AND take_id = ${takeId} AND owner_id = ${ownerId} AND status = 'done'`
      if (!fix?.output_asset_id) fail(404, 'not_found', 'Audio version is not ready.')
      assetId = fix.output_asset_id
    }
    await ownedAsset(tx, ownerId, assetId)
    await tx`UPDATE take_audio_sources SET active_fix_id = ${parsed.data.audioFixId}, revision = revision + 1 WHERE take_id = ${takeId}`
    await tx`UPDATE generation_takes SET output_asset_id = ${assetId}, updated_at = now() WHERE id = ${takeId}`
  })
  return getTakeAudio(ownerId, takeId)
}

/** Called from account/project lifecycle under the owner lock; submitted work is never cancelled speculatively. */
export async function cancelQueuedAudio(tx: postgres.TransactionSql, ownerId: string, reason: 'account_blocked' | 'nsfw_disabled' | 'project_deleted') {
  const rows = await tx`UPDATE take_audio_fixes f SET status = 'failed', error_code = ${reason}, reserved_bytes = 0,
    lease_token = NULL, lease_until = NULL, updated_at = now() FROM generation_takes t JOIN generations g ON g.id = t.generation_id
    WHERE f.take_id = t.id AND f.owner_id = ${ownerId} AND f.status IN ('queued','preparing')
      AND (${reason} <> 'nsfw_disabled' OR g.draft->>'modelId' = 'h3-eros-max')
      AND (${reason} <> 'project_deleted' OR g.deleted_at IS NOT NULL) RETURNING f.id`
  for (const row of rows) await settleAudioTokens(tx, ownerId, row.id, 'release')
}
