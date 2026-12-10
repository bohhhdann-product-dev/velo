import type { CreatedCredential, DeveloperSetup } from './types'

export type McpClient = 'claude' | 'codex'
export const MCP_CLIENTS = [
  { id: 'claude', label: 'Claude Desktop', file: 'vela-mcp-config.json', language: 'json' },
  { id: 'codex', label: 'ChatGPT / Codex', file: 'vela-mcp-config.toml', language: 'toml' },
] as const

export function mcpConfiguration(setup: DeveloperSetup, token: string, client: McpClient): string {
  const { command, args } = setup.mcp
  const env = { VELA_API_URL: setup.apiOrigin, VELA_API_TOKEN: token }
  if (client === 'claude') return JSON.stringify({ mcpServers: { vela: { command, args, env } } }, null, 2)
  return `[mcp_servers.vela]\ncommand = ${JSON.stringify(command)}\nargs = ${JSON.stringify(args)}\n\n[mcp_servers.vela.env]\nVELA_API_URL = ${JSON.stringify(env.VELA_API_URL)}\nVELA_API_TOKEN = ${JSON.stringify(token)}\n`
}

export function credentialTestPath(created: CreatedCredential): string | null {
  const scope = created.credential.scopes
  if (scope.includes('models:read')) return '/api/v1/models'
  if (scope.includes('balance:read')) return '/api/v1/balance'
  if (scope.includes('projects:read')) return '/api/v1/projects?limit=1'
  if (scope.includes('assets:read')) return '/api/v1/assets?limit=1'
  return null
}

/** Tests only an owned read endpoint. No response metadata is retained or shown. */
export async function testCredentialAccess(created: CreatedCredential, signal: AbortSignal, request = fetch): Promise<void> {
  const path = credentialTestPath(created)
  if (!path) throw new Error('This key only allows quotes. Use a saved generator to check it through the API.')
  const response = await request(path, { headers: { Authorization: `Bearer ${created.token}` }, credentials: 'omit', redirect: 'error', cache: 'no-store', signal })
  await response.body?.cancel()
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'This key has expired or been revoked.',
      403: 'Check this key’s permissions and your account’s legal review.',
      404: 'The local developer API is unavailable.',
      429: 'Too many requests. Wait 60 seconds and try again.',
    }
    throw new Error(messages[response.status] ?? 'The API is unavailable. Try again shortly.')
  }
}
