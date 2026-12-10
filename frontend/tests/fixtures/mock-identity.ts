import { randomUUID } from 'node:crypto'
import { startIdentityVerification, completeMockIdentityVerification } from '../../server/services/identity-verification'

/** Explicit synthetic fixture, using the real mock workflow; never writes approval rows directly. */
export async function approveMockIdentity(ownerId: string) {
  process.env.NODE_ENV = 'test'
  process.env.VELA_KYC_MODE = 'mock'
  const previous = process.env.VELA_KYC_MOCK_RESULT
  process.env.VELA_KYC_MOCK_RESULT = 'approved'
  try {
    const pending = await startIdentityVerification(ownerId, { clientMutationId: randomUUID() })
    if (pending.canCreateReal) return pending
    return await completeMockIdentityVerification(ownerId, pending.sessionId!, { clientMutationId: randomUUID() })
  } finally {
    if (previous === undefined) delete process.env.VELA_KYC_MOCK_RESULT
    else process.env.VELA_KYC_MOCK_RESULT = previous
  }
}
