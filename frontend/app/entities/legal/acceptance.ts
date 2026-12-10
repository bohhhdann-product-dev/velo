export type LegalAcceptanceMode = 'draft_acknowledgement' | 'terms_acceptance'
export interface LegalAcceptanceStatus {
  required: boolean
  mode: LegalAcceptanceMode | null
  release: {
    version: string
    contentHash: string
    status: 'draft' | 'published'
    effectiveAt: string | null
    locale: string
    statement: string
    documents: Array<{ id: string; title: string; path: string }>
  }
  acceptedAt: string | null
}
export interface LegalAcceptanceInput {
  version: string
  contentHash: string
  accepted: true
}
export interface LegalAcceptanceRecord {
  id: string
  userId: string
  version: string
  contentHash: string
  mode: LegalAcceptanceMode
  acceptedAt: string
  ipAddress: string | null
  ipSource: string
  userAgent: string
  device: { type: string; browser: string; os: string }
  statement: string
}
export interface AdminLegalHistoryResponse {
  acceptances: LegalAcceptanceRecord[]
  truncated: boolean
}
