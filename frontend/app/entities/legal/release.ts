import { LEGAL_DOCUMENTS, LEGAL_VERSION, type LegalDocumentData } from './documents'
import type { LegalDocumentId } from './routes'

export interface LegalRelease {
  version: string
  status: 'draft' | 'published'
  effectiveAt: string | null
  locale: 'en'
  statement: string
  documents: Record<LegalDocumentId, LegalDocumentData>
}

/** A release is immutable once recorded. Every text/statement change needs a new version. */
export const LEGAL_RELEASE: LegalRelease = {
  version: LEGAL_VERSION,
  status: 'draft',
  effectiveAt: null,
  locale: 'en',
  statement: 'I have reviewed the draft Terms of Service, Acceptable Use and Tokens, Payments & Refunds policies, and the Privacy and Browser Storage notices. I understand that these documents are drafts and this records acknowledgement, not acceptance of an effective service agreement.',
  documents: LEGAL_DOCUMENTS,
}
