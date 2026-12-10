import { createHash } from 'node:crypto'
import { fail } from '../media'

/** Local substitute for KYCAID's applicant/session decision boundary.
 * It performs no HTTP request, collects no identity evidence and cannot attest
 * to a real person's identity. A future KYCAID adapter must validate signatures
 * and retrieve the applicant result server-side before returning a decision. */
export const mockKycaidProvider = {
  applicantId(ownerId: string) {
    return `mock_kycaid_${createHash('sha256').update(ownerId).digest('hex')}`
  },
  async decision(_applicantId: string, _sessionId: string): Promise<'approved' | 'declined'> {
    const fixture = process.env.VELA_KYC_MOCK_RESULT ?? 'approved'
    if (fixture !== 'approved' && fixture !== 'rejected')
      fail(503, 'verification_unavailable', 'The verification simulator is not configured correctly.')
    return fixture === 'approved' ? 'approved' : 'declined'
  },
}
