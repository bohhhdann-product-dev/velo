import { createHash, randomUUID } from 'node:crypto'
import { readFile, writeFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { getHeader, type H3Event } from 'h3'
import { getDb } from '../utils/db'
import { assetDto, assertMediaQuota, cleanFilename, fail, lockOwner, rollbackFiles, type AssetRow } from './media'
import { getStorage } from './storage'
import { replayReceipt } from './mutation-receipts'
import { probeMedia, runMediaTool, withMediaFiles, throwIfMediaToolUnavailable } from './audio/ffmpeg'

export const MAX_VIDEO_UPLOAD = 50 * 1024 * 1024

export async function normalizeReferenceVideo(bytes: Buffer, mime: string) {
  if (!bytes.length || bytes.length > MAX_VIDEO_UPLOAD) fail(413, 'video_too_large', 'Choose a video up to 50 MB.')
  if (!['video/mp4', 'video/quicktime'].includes(mime) || bytes.toString('ascii', 4, 8) !== 'ftyp')
    fail(415, 'invalid_video', 'Choose an MP4 or MOV video.')
  return withMediaFiles(async directory => {
    const input = join(directory, 'input.mov'), output = join(directory, 'source.mp4'), poster = join(directory, 'preview.jpg')
    await writeFile(input, bytes, { mode: 0o600 })
    const facts = await probeMedia(input)
    const video = facts.streams.find(stream => stream.codec_type === 'video')
    const width = video?.width ?? 0, height = video?.height ?? 0
    const [numerator, denominator] = (video?.avg_frame_rate ?? '0/1').split('/').map(Number)
    const fps = numerator! / denominator!
    if (facts.durationMs < 2000 || facts.durationMs > 15_000) fail(400, 'invalid_video_duration', 'Use a reference video between 2 and 15 seconds.')
    if (!video || !['h264', 'hevc'].includes(video.codec_name ?? '') || !Number.isFinite(fps) || fps < 24 || fps > 60
      || width < 300 || height < 300 || width > 6000 || height > 6000 || width / height < 0.4 || width / height > 2.5
      || width * height < 407_696 || width * height > 8_295_044)
      fail(400, 'invalid_reference_video', 'Use H.264 or H.265 video at 24–60 fps, at least 480p and no larger than 4K.')
    // Local files only; no playlists or external references. Strip metadata while
    // preserving the picture stream. Canonical AAC audio makes MOV safe for MP4.
    const sourceArgs = ['-v', 'error', '-nostdin', '-threads', '1', '-protocol_whitelist', 'file', '-f', 'mov', '-enable_drefs', '0', '-i', input]
    await runMediaTool('ffmpeg', [...sourceArgs, '-map', '0:V:0', '-map', '0:a:0?', '-map_metadata', '-1', '-c:v', 'copy',
      '-c:a', 'aac', '-b:a', '128k', '-t', '15', '-movflags', '+faststart', '-f', 'mp4', output])
    await runMediaTool('ffmpeg', [...sourceArgs, '-map', '0:V:0', '-frames:v', '1', '-vf', 'scale=720:720:force_original_aspect_ratio=decrease', '-q:v', '3', poster])
    if ((await stat(output)).size > MAX_VIDEO_UPLOAD) fail(413, 'video_too_large', 'This video exceeds 50 MB after preparation.')
    return { source: await readFile(output), preview: await readFile(poster), width, height, durationMs: facts.durationMs }
  }).catch(error => { throwIfMediaToolUnavailable(error); throw error })
}

export async function uploadReferenceVideo(ownerId: string, bytes: Buffer, mime: string, name: string, clientMutationId: string) {
  if (!/^[A-Za-z0-9_-]{8,120}$/.test(clientMutationId)) fail(400, 'invalid_mutation_id', 'A unique upload ID is required.')
  const fingerprint = createHash('sha256').update(JSON.stringify([name, mime])).update(bytes).digest('hex')
  const db = getDb()
  // Replays need no conversion and work even when the media tools are restarting.
  const replay = async () => {
    const [receipt] = await db`SELECT fingerprint, reply, created_at > now() - interval '7 days' AS replayable FROM mutation_receipts
      WHERE owner_id = ${ownerId} AND scope = 'assets:video' AND client_mutation_id = ${clientMutationId}`
    if (!receipt) return null
    if (receipt.fingerprint !== fingerprint) fail(409, 'mutation_id_reused', 'This upload ID belongs to a different file.')
    return replayReceipt(receipt.reply, receipt.replayable) as ReturnType<typeof assetDto>
  }
  const prior = await replay()
  if (prior) return prior
  const media = await normalizeReferenceVideo(bytes, mime)
  const written: string[] = []
  try {
    return await db.begin(async tx => {
      await lockOwner(tx, ownerId)
      const [existing] = await tx`SELECT fingerprint, reply, created_at > now() - interval '7 days' AS replayable FROM mutation_receipts
        WHERE owner_id = ${ownerId} AND scope = 'assets:video' AND client_mutation_id = ${clientMutationId}`
      if (existing) {
        if (existing.fingerprint !== fingerprint) fail(409, 'mutation_id_reused', 'This upload ID belongs to a different file.')
        return replayReceipt(existing.reply, existing.replayable) as ReturnType<typeof assetDto>
      }
      const size = media.source.length + media.preview.length
      await assertMediaQuota(tx, ownerId, size)
      const id = randomUUID(), sourceKey = `media/${id}/source.mp4`, previewKey = `media/${id}/preview.jpg`
      const [asset] = await tx<AssetRow[]>`INSERT INTO assets(id, owner_id, name, kind, mime_type, preview_mime_type, size_bytes,
          width, height, duration_ms, source_key, preview_key, sha256)
        VALUES (${id}, ${ownerId}, ${cleanFilename(name)}, 'upload', 'video/mp4', 'image/jpeg', ${size}, ${media.width}, ${media.height},
          ${media.durationMs}, ${sourceKey}, ${previewKey}, ${createHash('sha256').update(media.source).digest('hex')}) RETURNING *`
      written.push(sourceKey); await getStorage().put(sourceKey, media.source, 'video/mp4')
      written.push(previewKey); await getStorage().put(previewKey, media.preview, 'image/jpeg')
      const response = { ...assetDto(asset!), durationS: media.durationMs / 1000 }
      await tx`INSERT INTO mutation_receipts(owner_id, scope, client_mutation_id, fingerprint, reply)
        VALUES (${ownerId}, 'assets:video', ${clientMutationId}, ${fingerprint}, ${tx.json(response)})`
      return response
    })
  } catch (error) { await rollbackFiles(ownerId, written); throw error }
}

let activeUploads = 0
export async function receiveVideoUpload(ownerId: string, event: H3Event) {
  if (activeUploads >= 2) fail(429, 'media_busy', 'Video uploads are busy. Try again shortly.')
  activeUploads++
  try { return await readAndStoreVideo(ownerId, event) } finally { activeUploads-- }
}
async function readAndStoreVideo(ownerId: string, event: H3Event) {
  const contentType = getHeader(event, 'content-type') ?? ''
  if (!/^multipart\/form-data\s*;/i.test(contentType)) fail(415, 'invalid_upload', 'Use multipart form data with one file.')
  const limit = MAX_VIDEO_UPLOAD + 64 * 1024
  if (Number(getHeader(event, 'content-length')) > limit) fail(413, 'video_too_large', 'Choose a video up to 50 MB.')
  const chunks: Buffer[] = []; let size = 0
  for await (const chunk of event.node.req.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.from(chunk); size += bytes.length
    if (size > limit) { event.node.req.resume(); fail(413, 'video_too_large', 'Choose a video up to 50 MB.') }
    chunks.push(bytes)
  }
  let form: FormData
  try { form = await new Response(Buffer.concat(chunks), { headers: { 'content-type': contentType } }).formData() }
  catch { fail(400, 'invalid_upload', 'Malformed multipart upload.') }
  const file = form!.get('file'), mutation = form!.get('clientMutationId')
  if (!file || typeof file === 'string' || typeof mutation !== 'string' || form!.getAll('clientMutationId').length !== 1
    || [...form!.values()].filter(v => typeof v !== 'string').length !== 1) fail(400, 'invalid_upload', 'Choose exactly one video.')
  return uploadReferenceVideo(ownerId, Buffer.from(await file.arrayBuffer()), file.type, file.name, mutation)
}
