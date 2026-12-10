import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createError, defineEventHandler, getHeader, getRequestURL, setHeader, type H3Event } from 'h3'

const proofHeader = 'x-vela-internal-dev-loopback'
const proofEnvironment = 'VELA_INTERNAL_DEV_LOOPBACK_PROOF'
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

function localHost(event: H3Event): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(
      getRequestURL(event, { xForwardedHost: false, xForwardedProto: false }).hostname,
    )
  } catch { return false }
}

/** Runs in Nitro's outer development server, before its Unix-socket proxy. */
export function createDeveloperDevIngress() {
  if (process.env.NODE_ENV !== 'development') throw new Error('Developer ingress requires development mode')
  // This private process value is inherited by the Nitro worker; it is never runtimeConfig or client state.
  const proof = randomBytes(32).toString('hex')
  process.env[proofEnvironment] = proof
  return defineEventHandler(event => {
    // Never let a caller supply proof, including duplicate or spoofed forwarding headers.
    delete event.node.req.headers[proofHeader]
    if (process.env.NODE_ENV !== 'development' || !localHost(event)
      || !loopback.has(event.node.req.socket.remoteAddress ?? '')) {
      setHeader(event, 'Cache-Control', 'private, no-store')
      throw createError({ statusCode: 404, statusMessage: 'Not found' })
    }
    event.node.req.headers[proofHeader] = proof
  })
}

export function isDeveloperLocalRequest(event: H3Event): boolean {
  if (!localHost(event)) return false
  const socket = event.node.req.socket
  // A Nitro worker's TCP fallback sees only its proxy peer. Fail closed instead of treating that as the caller.
  if (loopback.has(socket.remoteAddress ?? '') && process.env.NITRO_DEV_WORKER_ID === undefined) return true
  // A missing address alone is insufficient. Only Nitro's genuine local Unix transport may carry proof.
  const unixSocket = !socket.remoteAddress && !socket.localAddress && !socket.remotePort && !socket.localPort
    && socket.readable && socket.writable && typeof socket.address === 'function'
    && Object.keys(socket.address() ?? {}).length === 0
  if (process.env.NODE_ENV !== 'development' || !unixSocket) return false
  const expected = process.env[proofEnvironment]
  const supplied = getHeader(event, proofHeader)
  if (!expected || !/^[a-f0-9]{64}$/.test(expected) || typeof supplied !== 'string' || !/^[a-f0-9]{64}$/.test(supplied))
    return false
  return timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))
}
