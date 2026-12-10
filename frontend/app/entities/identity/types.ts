export type VerificationStatus = 'not_started' | 'pending' | 'approved' | 'rejected'

/** Mock approval is a development workflow result, never provider portrait authorization. */
export interface VerificationState {
  status: VerificationStatus
  mode: 'mock' | 'unavailable'
  provider: 'mock'
  emulatedProvider: 'kycaid'
  sessionId: string | null
  approvedAt: number | null
  canStart: boolean
  canCreateReal: boolean
  isMock: true
}

export interface VerificationResponse { verification: VerificationState }
