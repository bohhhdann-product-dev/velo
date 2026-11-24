import { createError, getHeader, getRequestURL, setHeader, type H3Event } from 'h3'
import { requireIdentity, requireUser } from './auth'
import { authenticateCredential, type Scope } from '../services/developer/credentials'

export function assertDeveloperApiEnabled(event: H3Event) {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const address = event.node.req.socket.remoteAddress
  const host = getRequestURL(event, { xForwardedHost: false, xForwardedProto: false }).hostname
  if (process.env.VELA_DEVELOPER_API_ENABLED !== 'true' || process.env.NODE_ENV === 'production'
    || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address ?? '')
    || !['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }
}
export async function requireDeveloper(event: H3Event, scope: Scope) {
  assertDeveloperApiEnabled(event)
  // No cookies, query-string tokens, local-auth token, or Clerk session fallback.
  const authorization = getHeader(event, 'authorization') ?? ''
  return authenticateCredential(authorization.startsWith('Bearer ') ? authorization.slice(7) : '', scope)
}
export async function requireCredentialManager(event: H3Event, creating = false) {
  assertDeveloperApiEnabled(event)
  if (process.env.VELA_AUTH_MODE && process.env.VELA_AUTH_MODE !== 'clerk') {
    throw createError({ statusCode: 403, statusMessage: 'A verified Clerk session is required' })
  }
  // Listing/revoking remains possible after a legal release changes.
  return creating ? requireUser(event) : requireIdentity(event)
}
/** Never serialize database errors, request headers, tokens, or SQL bindings. */
export function developerError(error: unknown): never {
  const e = error as { statusCode?: number; data?: { code?: string }; statusMessage?: string }
  const status = e?.statusCode && e.statusCode >= 400 && e.statusCode < 500 ? e.statusCode : 503
  throw createError({ statusCode: status, statusMessage: status === 503 ? 'Developer API unavailable' : e.statusMessage,
    data: { code: status === 503 ? 'unavailable' : e.data?.code ?? 'request_rejected' } })
}
