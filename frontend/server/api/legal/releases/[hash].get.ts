import { defineEventHandler, getRouterParam, send, setHeader } from 'h3'
import { getLegalSnapshotJson } from '../../../services/legal'

export default defineEventHandler(async event => {
  const hash = getRouterParam(event, 'hash') ?? ''
  const snapshot = await getLegalSnapshotJson(hash)
  setHeader(event, 'Cache-Control', 'public, max-age=31536000, immutable')
  setHeader(event, 'ETag', `"${hash}"`)
  // Send the archived UTF-8 bytes directly. Returning an object allows Nitro's
  // development serializer to pretty-print it, invalidating the byte hash/ETag.
  return send(event, snapshot, 'application/json; charset=utf-8')
})
