import { createError } from 'h3'

const unavailable = new Set([
  'CredentialsProviderError', 'ExpiredToken', 'ExpiredTokenException',
  'InvalidAccessKeyId', 'InvalidToken', 'SignatureDoesNotMatch', 'AccessDenied',
])

// A storage session belongs to the server, not the signed-in Vela user.
// Never turn its failure into a login prompt or return provider credential details.
export function rethrowStorageError(cause: unknown): never {
  const name = cause && typeof cause === 'object' && 'name' in cause ? String(cause.name) : ''
  if (unavailable.has(name)) {
    const message = 'Image storage is temporarily unavailable. Please try again shortly.'
    throw createError({ statusCode: 503, statusMessage: message,
      data: { code: 'storage_unavailable', message } })
  }
  throw cause
}
