export const LEGAL_LINKS = [
  { id: 'terms', path: '/terms', title: 'Terms of service', summary: 'Using Vela, your account and your content.' },
  { id: 'privacy', path: '/privacy', title: 'Privacy notice', summary: 'Personal data, service providers and your choices.' },
  { id: 'acceptable-use', path: '/acceptable-use', title: 'Acceptable use', summary: 'Content rules and responsible use of the studio.' },
  { id: 'refunds', path: '/refunds', title: 'Tokens, payments & refunds', summary: 'Token balances, generation charges and payment status.' },
  { id: 'cookies', path: '/cookies', title: 'Cookies & browser storage', summary: 'Sign-in technology and local draft recovery.' },
] as const

export type LegalDocumentId = typeof LEGAL_LINKS[number]['id']

export function isLegalReleaseHash(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
}

/** Unknown, repeated or empty query values must not silently select another document. */
export function legalArchiveDocument(value: unknown): LegalDocumentId | null {
  if (value === undefined) return 'terms'
  return typeof value === 'string' && LEGAL_LINKS.some(link => link.id === value)
    ? value as LegalDocumentId : null
}

/** Only these exact pages bypass the workspace authentication boundary. */
export function isPublicLegalRoute(path: string): boolean {
  const normalized = path.replace(/\/+$/, '')
  return normalized === '/legal' || LEGAL_LINKS.some(link => link.path === normalized)
    || /^\/legal\/releases\/[a-f0-9]{64}$/.test(normalized)
}
