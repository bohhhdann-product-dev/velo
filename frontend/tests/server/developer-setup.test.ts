import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { createServer, request as httpRequest, type IncomingHttpHeaders } from 'node:http'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, toNodeListener } from 'h3'
import { developerSetup } from '../../server/services/developer/setup'
import setupRoute from '../../server/api/developer/setup.get'

test('local setup returns a usable numeric origin and existing adapter without credentials', async () => {
  const root = await mkdtemp(join(tmpdir(), 'vela-developer-setup-'))
  try {
    await mkdir(join(root, 'frontend'))
    const entry = join(root, 'integrations/vela-mcp/src/index.mjs')
    await mkdir(join(root, 'integrations/vela-mcp/src'), { recursive: true })
    await writeFile(entry, '// Synthetic adapter fixture.\n')
    const setup = await developerSetup(new URL('http://localhost:3457/api/developer/setup?ignored=yes'), '127.0.0.1', join(root, 'frontend'))
    assert.deepEqual(setup, {
      apiOrigin: 'http://127.0.0.1:3457', apiBaseUrl: 'http://127.0.0.1:3457/api/v1',
      mcp: { command: process.execPath, args: [entry], transport: 'stdio' },
    })
    assert.equal((await developerSetup(new URL('http://localhost:3457'), '::1', root)).apiOrigin, 'http://[::1]:3457')
    assert.equal((await developerSetup(new URL('http://[::1]:4567'), undefined, root)).apiOrigin, 'http://[::1]:4567')
    assert.equal((await developerSetup(new URL('http://127.0.0.1:4567'), undefined, root)).apiOrigin, 'http://127.0.0.1:4567')
    assert.ok(!JSON.stringify(setup).includes('token'))
    for (const url of ['https://127.0.0.1:3457', 'http://example.com', 'http://user:password@127.0.0.1'])
      await assert.rejects(developerSetup(new URL(url), undefined, root), { statusCode: 503 })
    await rm(entry)
    await assert.rejects(developerSetup(new URL('http://127.0.0.1:3457'), undefined, root), { statusCode: 503 })
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('setup HTTP route fails closed before exposing local paths or consulting account data', async () => {
  const keys = ['VELA_DEVELOPER_API_ENABLED', 'NODE_ENV', 'VELA_AUTH_MODE', 'VELA_ALLOWED_ORIGINS',
    'CLERK_SECRET_KEY', 'CLERK_PUBLISHABLE_KEY', 'NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CLERK_ISSUER_URL'] as const
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  const app = createApp({ debug: false })
  app.use('/api/developer/setup', setupRoute)
  const server = createServer(toNodeListener(app))
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
    process.env.NODE_ENV = 'test'
    process.env.VELA_DEVELOPER_API_ENABLED = 'false'
    process.env.VELA_AUTH_MODE = 'clerk'
    const check = async (status: number, headers?: Record<string, string>) => {
      // Raw HTTP preserves a supplied Host; fetch can replace it with the URL host.
      const response = await new Promise<{ status: number; headers: IncomingHttpHeaders; body: string }>((resolve, reject) => {
        const request = httpRequest(`${origin}/api/developer/setup`, { headers }, result => {
          let body = ''
          result.setEncoding('utf8')
          result.on('data', chunk => { body += chunk })
          result.on('end', () => resolve({ status: result.statusCode!, headers: result.headers, body }))
          result.on('error', reject)
        })
        request.on('error', reject)
        request.end()
      })
      assert.equal(response.status, status)
      assert.equal(response.headers['cache-control'], 'private, no-store')
      const body = response.body
      assert.ok(!body.includes(process.execPath))
      assert.ok(!body.includes('integrations/vela-mcp'))
      return JSON.parse(body)
    }
    await check(404)
    process.env.VELA_DEVELOPER_API_ENABLED = 'true'
    process.env.NODE_ENV = 'production'
    await check(404)
    process.env.NODE_ENV = 'test'
    process.env.VELA_AUTH_MODE = 'local'
    await check(403, { authorization: 'Bearer synthetic-local-auth-token' })
    process.env.VELA_AUTH_MODE = 'clerk'
    await check(404, { host: 'example.com', 'x-forwarded-host': '127.0.0.1', 'x-forwarded-proto': 'http' })
    process.env.VELA_ALLOWED_ORIGINS = origin
    for (const key of ['CLERK_SECRET_KEY', 'CLERK_PUBLISHABLE_KEY', 'NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CLERK_ISSUER_URL']) delete process.env[key]
    const failure = await check(503)
    assert.equal(failure.data.code, 'unavailable')
    assert.equal(failure.statusMessage, 'Developer API unavailable')
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }
})
