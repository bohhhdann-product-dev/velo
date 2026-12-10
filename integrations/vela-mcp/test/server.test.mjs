import assert from 'node:assert/strict'
import test from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { apiClient, createServer } from '../src/server.mjs'
const token = 'vela_pat_00000000-0000-4000-8000-000000000000_' + 'a'.repeat(43)

test('tools negotiate through the official SDK, validate arguments and expose no paid/write capabilities', async () => {
  const calls = []
  const server = createServer(async (...args) => { calls.push(args); return { items: [] } })
  const client = new Client({ name: 'test', version: '1' })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  await client.connect(b)
  try {
    const { tools } = await client.listTools()
    assert.equal(tools.length, 6)
    for (const tool of tools) assert.deepEqual(tool.annotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false })
    await client.callTool({ name: 'vela_generation_quote', arguments: { projectId: 'p1', generatorId: 'g1', expectedRevision: 2 } })
    assert.deepEqual(calls[0], ['projects/p1/generation-quote', { generatorId: 'g1', expectedRevision: 2 }, 'POST'])
    const bad = await client.callTool({ name: 'vela_projects', arguments: { limit: 51, ownerId: 'bob' } })
    assert.equal(bad.isError, true)
    assert.equal(calls.length, 1)
  } finally { await client.close(); await server.close() }
})
test('HTTP adapter pins loopback, forbids redirects, bounds response and never relays backend errors', async () => {
  for (const baseUrl of ['https://example.com', 'http://localhost:3000', 'http://127.0.0.1/other', 'http://user@127.0.0.1', 'http://127.0.0.1?token=bad']) {
    assert.throws(() => apiClient({ baseUrl, token }))
  }
  const config = { baseUrl: 'http://127.0.0.1:3000', token }
  const call = apiClient(config, async (url, options) => {
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.authorization, `Bearer ${token}`)
    assert.equal(url.pathname, '/api/v1/assets')
    return new Response(JSON.stringify({ items: [] }))
  })
  assert.deepEqual(await call('assets'), { items: [] })
  await assert.rejects(apiClient(config, async () => new Response('x'.repeat(65537)))('assets'), /output limit/)
  await assert.rejects(apiClient(config, async () => new Response(token, { status: 401 }))('assets'), { message: 'Vela API request failed (401)' })
})

test('stdio child process handshakes and calls the same authenticated local HTTP API', async () => {
  const { createServer: httpServer } = await import('node:http')
  const { once } = await import('node:events')
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js')
  const { fileURLToPath } = await import('node:url')
  const received = []
  const http = httpServer((req, res) => {
    received.push({ url: req.url, authorization: req.headers.authorization })
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ availableTokens: 0 }))
  })
  http.listen(0, '127.0.0.1'); await once(http, 'listening')
  const transport = new StdioClientTransport({ command: process.execPath,
    args: [fileURLToPath(new URL('../src/index.mjs', import.meta.url))], stderr: 'pipe',
    env: { VELA_API_URL: `http://127.0.0.1:${http.address().port}`, VELA_API_TOKEN: token } })
  const client = new Client({ name: 'stdio-fixture', version: '1' })
  let stderr = ''
  transport.stderr?.on('data', chunk => { stderr += chunk.toString() })
  try {
    await client.connect(transport)
    const result = await client.callTool({ name: 'vela_balance', arguments: {} })
    assert.deepEqual(result.structuredContent, { availableTokens: 0 })
    assert.deepEqual(received, [{ url: '/api/v1/balance', authorization: `Bearer ${token}` }])
    assert.equal(stderr, '')
  } finally { await client.close(); http.close(); await once(http, 'close') }
})
