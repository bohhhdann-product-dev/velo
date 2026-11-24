export const DEVELOPER_SCOPES = [
  { id: 'models:read', label: 'Models', description: 'Read model names and capabilities.' },
  { id: 'balance:read', label: 'Token balance', description: 'Check available and reserved tokens.' },
  { id: 'projects:read', label: 'Projects', description: 'List your projects and saved generators.' },
  { id: 'assets:read', label: 'Asset metadata', description: 'Read file names and dimensions, without file contents.' },
  { id: 'generations:quote', label: 'Price estimates', description: 'Calculate the cost of a saved generator. No spending.' },
] as const

export type DeveloperScope = typeof DEVELOPER_SCOPES[number]['id']
export interface DeveloperCredential {
  id: string
  name: string
  scopes: readonly DeveloperScope[]
  createdAt: string
  expiresAt: string
  revokedAt: string | null
  lastUsedAt: string | null
}
export interface DeveloperSetup {
  apiBaseUrl: string
  apiOrigin: string
  mcp: { command: string; args: readonly string[]; transport: 'stdio' }
}
export interface CreateCredentialInput {
  name: string
  scopes: DeveloperScope[]
  expiresInDays: number
}
export interface CreatedCredential {
  credential: DeveloperCredential
  token: string
}
