import { createError, type H3Event } from 'h3'
import { mockVerificationEnabled } from '../services/identity-verification'
import { isDeveloperLocalRequest } from './developer-local'

export function assertMockIdentityRequest(event: H3Event) {
  if (!mockVerificationEnabled() || !isDeveloperLocalRequest(event))
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
}
