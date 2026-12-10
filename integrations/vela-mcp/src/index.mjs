import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { apiClient, createServer } from './server.mjs'

try {
  const server = createServer(apiClient({ baseUrl: process.env.VELA_API_URL ?? 'http://127.0.0.1:3000', token: process.env.VELA_API_TOKEN }))
  await server.connect(new StdioServerTransport())
} catch {
  // Stdout belongs exclusively to MCP. Never print config, credentials or caught errors.
  process.stderr.write('Vela MCP could not start. Check local API URL and credential configuration.\n')
  process.exitCode = 1
}
