export interface TokenPack {
  id: string
  tokens: number
  priceCents: number
  currency: 'USD'
}

export interface TokenWallet {
  discountPercent: number
  nsfwEnabled: boolean
  isAdmin: boolean
  availableTokens: number
  reservedTokens: number
  totalTokens: number
  welcomeTokens: number
  tokenUsd: number
  demoCheckoutEnabled: boolean
  packs: TokenPack[]
  ledger: { id: string; kind: string; amount: number; createdAt: number; label: string }[]
}

export interface TokenCheckout extends TokenPack {
  packId: string
  status: 'pending' | 'paid'
  demo: boolean
  createdAt: number
}

export const formatTokens = (value: number, locale = 'en-US') => new Intl.NumberFormat(locale).format(value)
export const formatPrice = (cents: number, locale = 'en-US') => new Intl.NumberFormat(locale, {
  style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 2,
}).format(cents / 100)
