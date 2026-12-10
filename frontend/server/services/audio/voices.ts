import { createHash, randomUUID } from 'node:crypto'
import { getHeader, type H3Event } from 'h3'
import type postgres from 'postgres'
import { getDb } from '../../utils/db'
import { ASSET_ID, assetUrl, fail, lockOwner, ownedAsset, assertMediaQuota, cleanFilename, rollbackFiles, assetIsUsed, type Db } from '../media'
import { getStorage } from '../storage'
import { assertAccountActive } from '../account-policy'
import { assertCharacterIdentity } from '../character-identity'
import { normalizeVoice } from './ffmpeg'
import { replayReceipt } from '../mutation-receipts'
import { MODELARK_VIDEO_MODELS } from '../generation/modelark-models'
import type { GenerationManifest } from '../generation/provider'
export interface VoiceReference { assetId: string; characterId: string; name: string; durationMs: number }
export type VoicedManifest = GenerationManifest & { voiceReferences?: VoiceReference[] }
async function character(db: Db, ownerId: string, id: string) {
  const [row] = await db`SELECT id, document FROM characters WHERE id = ${id} AND owner_id = ${ownerId} AND deleted_at IS NULL`
  if (!row) fail(404, 'not_found', 'Character not found.')
  return row
}
export async function getCharacterVoice(ownerId: string, id: string, db: Db = getDb()) {
  await character(db, ownerId, id)
  const [row] = await db`SELECT v.asset_id, v.duration_ms, a.name FROM character_voices v JOIN assets a ON a.id = v.asset_id
    WHERE v.character_id = ${id} AND v.owner_id = ${ownerId} AND a.deleted_at IS NULL`
  return { voice: row ? { assetId: row.asset_id as string, name: row.name as string, durationMs: Number(row.duration_ms), url: assetUrl(row.asset_id, 'source') } : null }
}
export async function readVoiceUpload(event: H3Event) {
  const contentType = getHeader(event, 'content-type') ?? ''
  if (!/^multipart\/form-data\s*;/i.test(contentType)) fail(415, 'invalid_upload', 'Choose one audio file.')
  const limit = 10 * 1024 * 1024 + 64 * 1024
  if (Number(getHeader(event, 'content-length')) > limit) fail(413, 'voice_too_large', 'Choose an audio file smaller than 10 MB.')
  let size = 0; const chunks: Buffer[] = []
  for await (const chunk of event.node.req.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk); size += bytes.length
    if (size > limit) { event.node.req.resume(); fail(413, 'voice_too_large', 'Choose an audio file smaller than 10 MB.') }
    chunks.push(bytes)
  }
  let form: FormData
  try { form = await new Response(Buffer.concat(chunks), { headers: { 'content-type': contentType } }).formData() }
  catch { fail(400, 'invalid_upload', 'The upload could not be read.') }
  const file = form!.get('file'), requestId = form!.get('requestId')
  if (!file || typeof file === 'string' || [...form!.values()].filter(v => typeof v !== 'string').length !== 1
    || typeof requestId !== 'string' || !ASSET_ID.test(requestId) || form!.getAll('requestId').length !== 1)
    fail(400, 'invalid_upload', 'Choose one audio file and a unique upload ID.')
  return { bytes: Buffer.from(await file.arrayBuffer()), name: file.name, requestId }
}
export async function uploadCharacterVoice(ownerId: string, id: string, input: { bytes: Buffer; name: string; requestId: string },
  convert = normalizeVoice) {
  const currentCharacter = await character(getDb(), ownerId, id)
  await assertAccountActive(getDb(), ownerId)
  if (!ASSET_ID.test(input.requestId)) fail(400, 'invalid_upload', 'A unique upload ID is required.')
  const fingerprint = createHash('sha256').update(input.name).update(input.bytes).digest('hex')
  const scope = `characters:${id}:voice`
  const lookup = async (db: Db) => {
    const [receipt] = await db`SELECT fingerprint, reply, created_at > now() - interval '7 days' AS replayable FROM mutation_receipts
      WHERE owner_id = ${ownerId} AND scope = ${scope} AND client_mutation_id = ${input.requestId}`
    if (!receipt) return null
    if (receipt.fingerprint !== fingerprint) fail(409, 'mutation_id_reused', 'This upload ID belongs to a different file.')
    return replayReceipt(receipt.reply, receipt.replayable) as Awaited<ReturnType<typeof getCharacterVoice>>
  }
  const existing = await lookup(getDb()); if (existing) return existing
  await assertCharacterIdentity(getDb(), ownerId, currentCharacter.document)
  const normalized = await convert(input.bytes)
  const written: string[] = []
  try {
    return await getDb().begin(async tx => {
      await lockOwner(tx, ownerId); const current = await character(tx, ownerId, id); await assertAccountActive(tx, ownerId)
      const replay = await lookup(tx); if (replay) return replay
      await assertCharacterIdentity(tx, ownerId, current.document)
      await assertMediaQuota(tx, ownerId, normalized.bytes.length)
      const [previous] = await tx`SELECT asset_id FROM character_voices WHERE character_id = ${id} AND owner_id = ${ownerId}`
      const assetId = randomUUID(), key = `media/${assetId}/source.wav`
      await tx`INSERT INTO assets(id, owner_id, name, kind, mime_type, size_bytes, source_key, preview_key, preview_mime_type, sha256)
        VALUES (${assetId}, ${ownerId}, ${cleanFilename(input.name)}, 'character_voice', 'audio/wav', ${normalized.bytes.length}, ${key}, NULL, NULL,
          ${createHash('sha256').update(normalized.bytes).digest('hex')})`
      written.push(key); await getStorage().put(key, normalized.bytes, 'audio/wav')
      await tx`INSERT INTO character_voices(character_id, owner_id, asset_id, duration_ms) VALUES (${id}, ${ownerId}, ${assetId}, ${normalized.durationMs})
        ON CONFLICT(character_id) DO UPDATE SET asset_id = excluded.asset_id, duration_ms = excluded.duration_ms`
      if (previous && !await assetIsUsed(tx, ownerId, previous.asset_id)) await tx`UPDATE assets SET deleted_at = now() WHERE id = ${previous.asset_id} AND owner_id = ${ownerId}`
      const response = await getCharacterVoice(ownerId, id, tx)
      await tx`INSERT INTO mutation_receipts(owner_id, scope, client_mutation_id, fingerprint, reply)
        VALUES (${ownerId}, ${scope}, ${input.requestId}, ${fingerprint}, ${tx.json(response)})`
      return response
    })
  } catch (error) { await rollbackFiles(ownerId, written); throw error }
}
export async function removeCharacterVoice(ownerId: string, id: string) {
  return getDb().begin(async tx => {
    await lockOwner(tx, ownerId); await character(tx, ownerId, id); await assertAccountActive(tx, ownerId)
    const [previous] = await tx`DELETE FROM character_voices WHERE character_id = ${id} AND owner_id = ${ownerId} RETURNING asset_id`
    if (previous && !await assetIsUsed(tx, ownerId, previous.asset_id)) await tx`UPDATE assets SET deleted_at = now() WHERE id = ${previous.asset_id} AND owner_id = ${ownerId}`
    return { voice: null }
  })
}
export async function currentCharacterVoices(db: Db, ownerId: string, references: GenerationManifest['references']) {
  const voices: VoiceReference[] = [], seen = new Set<string>()
  for (const ref of references) {
    if (!ref.characterVersionId) continue
    const [row] = await db`SELECT v.character_id, v.document->>'name' AS name, cv.asset_id, cv.duration_ms
      FROM character_versions v JOIN characters c ON c.id = v.character_id AND c.owner_id = v.owner_id
      JOIN character_voices cv ON cv.character_id = c.id AND cv.owner_id = c.owner_id
      JOIN assets a ON a.id = cv.asset_id AND a.owner_id = c.owner_id AND a.deleted_at IS NULL
      WHERE v.id = ${ref.characterVersionId} AND v.owner_id = ${ownerId} AND c.deleted_at IS NULL`
    if (!row || seen.has(row.character_id)) continue
    seen.add(row.character_id)
    voices.push({ assetId: row.asset_id, characterId: row.character_id, name: row.name || 'Character', durationMs: Number(row.duration_ms) })
  }
  return voices
}
/** Called under the generation owner's admission lock. The selected voice is immutable for this job. */
export async function pinCharacterVoices(tx: postgres.TransactionSql, ownerId: string, manifest: GenerationManifest): Promise<VoicedManifest> {
  if (manifest.provider === 'voplica' || manifest.draft.mode !== 'video' || manifest.draft.sound === false
    || manifest.references.some(ref => ref.role === 'first_frame' || ref.role === 'last_frame')) return manifest
  const voices = await currentCharacterVoices(tx, ownerId, manifest.references)
  const countLimit = manifest.draft.modelId === 'seedance-2-5-flash' ? 5 : manifest.draft.modelId.startsWith('seedance-2-0') ? 3 : 10
  const durationLimit = manifest.draft.modelId.startsWith('seedance-2-0') ? 15_000 : 30_000
  const mixedLimit = MODELARK_VIDEO_MODELS.find(model => model.id === manifest.draft.modelId)?.maxReferences ?? 0
  if (voices.length && manifest.references.length + voices.length > mixedLimit)
    fail(400, 'too_many_references', 'This model cannot use all connected images, videos and voices. Remove a reference before generating.')
  if (voices.length > countLimit || voices.reduce((sum, v) => sum + v.durationMs, 0) > durationLimit)
    fail(400, 'too_many_voices', 'This model cannot use all connected voices. Use fewer characters or shorter voice samples.')
  return voices.length ? { ...manifest, voiceReferences: voices,
    prompt: `${manifest.prompt}\n\n${voices.map((v, i) => `${v.name}: use the voice from audio ${i + 1} for this character's spoken lines.`).join('\n')}` } : manifest
}
/** Small normalized WAV samples stay private; only an admitted provider request receives their bytes. */
export async function signedAudioReferenceUrls(ownerId: string, references: VoiceReference[]) {
  const values: string[] = []
  for (const ref of references) {
    const asset = await ownedAsset(getDb(), ownerId, ref.assetId)
    if (asset.kind !== 'character_voice' || asset.mime_type !== 'audio/wav') fail(400, 'invalid_voice', 'The saved voice is unavailable.')
    const bytes = await getStorage().get(asset.source_key)
    if (bytes.length > 400_000) fail(400, 'invalid_voice', 'The saved voice exceeds the reference limit.')
    values.push(`data:audio/wav;base64,${bytes.toString('base64')}`)
  }
  return values
}
