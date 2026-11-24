import assert from 'node:assert/strict'
import test from 'node:test'
import { mcpConfiguration, credentialTestPath, testCredentialAccess } from '../app/entities/developer/configuration'
import type { CreatedCredential, DeveloperSetup, DeveloperScope } from '../app/entities/developer/types'

const setup: DeveloperSetup = { apiOrigin: 'http://127.0.0.1:3457', apiBaseUrl: 'http://127.0.0.1:3457/api/v1',
  mcp: { transport: 'stdio', command: '/test with spaces/node', args: ['/test "quoted"/Vela/integrations/vela-mcp/src/index.mjs'] } }
const key = (scopes: DeveloperScope[]): CreatedCredential => ({ token: 'synthetic_test_only', credential: {
  id: 'fixture', name: 'Synthetic', scopes, createdAt: '2026-11-24T00:00:00Z', expiresAt: '2026-12-24T00:00:00Z', revokedAt: null, lastUsedAt: null,
} })

test('Claude configuration preserves paths and puts the key only in the private environment', () => {
  const config = JSON.parse(mcpConfiguration(setup, key([]).token, 'claude')).mcpServers.vela
  assert.equal(config.command, setup.mcp.command)
  assert.deepEqual(config.args, setup.mcp.args)
  assert.deepEqual(config.env, { VELA_API_URL: setup.apiOrigin, VELA_API_TOKEN: key([]).token })
  assert.ok(!config.args.join(' ').includes(key([]).token))
})

test('TOML configuration escapes quoted paths and does not interpolate shell variables', () => {
  const config = mcpConfiguration(setup, 'test"\nvalue', 'codex')
  assert.ok(config.includes(`command = ${JSON.stringify(setup.mcp.command)}`))
  assert.ok(config.includes(`args = ${JSON.stringify(setup.mcp.args)}`))
  assert.ok(config.includes('VELA_API_TOKEN = "test\\"\\nvalue"'))
  assert.equal(config.match(/^\[mcp_servers\.vela\]$/gm)?.length, 1)
  assert.ok(!config.includes('${'))
})

test('credential check reads only a scope-allowed relative endpoint and discards metadata', async () => {
  const expected = [['models:read', '/api/v1/models'], ['balance:read', '/api/v1/balance'], ['projects:read', '/api/v1/projects?limit=1'], ['assets:read', '/api/v1/assets?limit=1']] as const
  for (const [scope, path] of expected) {
    let called = false
    await testCredentialAccess(key([scope]), new AbortController().signal, (async (url, options) => {
      called = true
      assert.equal(url, path)
      assert.equal(options?.credentials, 'omit')
      assert.equal(options?.redirect, 'error')
      assert.equal(options?.cache, 'no-store')
      assert.equal(options?.method, undefined)
      assert.deepEqual(options?.headers, { Authorization: 'Bearer synthetic_test_only' })
      return new Response('{"private":"data"}')
    }) as typeof fetch)
    assert.equal(called, true)
  }
  assert.equal(credentialTestPath(key(['generations:quote'])), null)
  await assert.rejects(testCredentialAccess(key(['generations:quote']), new AbortController().signal, (() => { throw new Error('must not fetch') }) as typeof fetch), /only allows quotes/)
})

test('credential check hides provider/backend response bodies on failure', async () => {
  for (const status of [401, 403, 404, 429, 503]) {
    await assert.rejects(testCredentialAccess(key(['models:read']), new AbortController().signal,
      (async () => new Response('DO_NOT_RELAY_PRIVATE_DATA', { status })) as typeof fetch), cause => {
        assert.ok(cause instanceof Error)
        assert.ok(!cause.message.includes('DO_NOT_RELAY'))
        return true
      })
  }
})
