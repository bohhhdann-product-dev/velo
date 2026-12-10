import { createHash } from 'node:crypto'
import { defineEventHandler, getHeader, getQuery, getRouterParam, sendStream, setHeader, setResponseStatus } from 'h3'
import { requireUser } from '../../../utils/auth'
import { getDb } from '../../../utils/db'
import { fail, ownedAsset } from '../../../services/media'
import { getStorage } from '../../../services/storage'
import { parseMediaRange } from '../../../services/media-range'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const asset = await ownedAsset(getDb(), user.id, getRouterParam(event, 'id') ?? '')
  const variant = getQuery(event).variant ?? 'preview'
  if (variant !== 'preview' && variant !== 'source' && variant !== 'view') fail(400, 'invalid_variant', 'Unknown media variant')
  const key = variant === 'source' ? asset.source_key : variant === 'view' ? asset.view_key : asset.preview_key
  if (!key) fail(404, 'preview_unavailable', 'No preview is available for this media')
  const storage = getStorage()
  const { size } = await storage.stat(key)
  const mimeType = variant === 'source' ? asset.mime_type : variant === 'view' ? 'image/jpeg' : asset.preview_mime_type ?? 'image/webp'
  setHeader(event, 'Content-Type', mimeType)
  setHeader(event, 'Content-Disposition', 'inline')
  // Revalidate every use: a cached file must never bypass account, block or deletion checks.
  const etag = `"${createHash('sha256').update(`${asset.id}:${variant}:${key}:${size}`).digest('hex')}"`
  setHeader(event, 'Cache-Control', 'private, no-cache')
  setHeader(event, 'ETag', etag)
  setHeader(event, 'Vary', 'Cookie, Authorization')
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  setHeader(event, 'Cross-Origin-Resource-Policy', 'same-origin')
  setHeader(event, 'Accept-Ranges', 'bytes')
  const validators = getHeader(event, 'if-none-match')?.split(',').map(value => value.trim().replace(/^W\//, '')) ?? []
  if (validators.includes(etag) || validators.includes('*')) {
    setResponseStatus(event, 304)
    return null
  }
  let range: ReturnType<typeof parseMediaRange>
  try { range = parseMediaRange(getHeader(event, 'range'), size) }
  catch {
    setResponseStatus(event, 416)
    setHeader(event, 'Content-Range', `bytes */${size}`)
    return null
  }
  if (range) {
    setResponseStatus(event, 206)
    setHeader(event, 'Content-Range', `bytes ${range.start}-${range.end}/${size}`)
  }
  setHeader(event, 'Content-Length', range ? range.end - range.start + 1 : size)
  return sendStream(event, await storage.stream(key, range ?? undefined))
})
