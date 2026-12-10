import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer, request as httpRequest } from 'node:http'
import test from 'node:test'
import postgres from 'postgres'
import { createApp, createRouter, toNodeListener } from 'h3'
import { migrate } from '../../scripts/migrate.mjs'
import { closeDb, getDb } from '../../server/utils/db'
import { SCOPES, createCredential, listCredentials, revokeCredential, authenticateCredential } from '../../server/services/developer/credentials'
import { developerOperation } from '../../server/services/developer/operations'
import { createProject } from '../../server/services/projects'
import { parseProjectCreate } from '../../server/utils/project-validation'
import apiRoute from '../../server/api/v1/[...path]'
import createRoute from '../../server/api/developer/credentials/index.post'
import listRoute from '../../server/api/developer/credentials/index.get'
import revokeRoute from '../../server/api/developer/credentials/[id].delete'

const databaseUrl = process.env.VELA_TEST_DATABASE_URL

test('developer API isolates owners, enforces policy and revocation, bounds requests and never spends', {
  skip: !databaseUrl && 'Set VELA_TEST_DATABASE_URL to an isolated loopback PostgreSQL database',
}, async t => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_api_test_${randomUUID().replaceAll('-', '')}`
  const admin = postgres(url.toString(), { max: 1, onnotice: () => {} })
  const saved = { ...process.env }
  const app = createApp({ debug: false })
  const router = createRouter()
  router.use('/api/v1/**:path', apiRoute)
  router.post('/api/developer/credentials', createRoute)
  router.get('/api/developer/credentials', listRoute)
  router.delete('/api/developer/credentials/:id', revokeRoute)
  app.use(router)
  const server = createServer(toNodeListener(app))
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    url.searchParams.set('search_path', schema)
    process.env.DATABASE_URL = url.toString()
    process.env.NODE_ENV = 'test'
    process.env.VELA_DEVELOPER_API_ENABLED = 'true'
    process.env.VELA_ALLOWED_ORIGINS = 'http://localhost:3000'
    process.env.VELA_AUTH_MODE = 'local'
    delete process.env.VELA_LEGAL_PREVIEW_ENABLED
    delete process.env.ARK_API_KEY
    delete process.env.VOPLICA_API_KEY
    await migrate(process.env.DATABASE_URL)
    const db = getDb()
    await db`INSERT INTO app_users(id) VALUES ('alice'), ('bob'), ('rate-owner'), ('cap-owner')`
    // Only synthetic fixtures in the disposable schema; no actual Clerk grant or consent.
    const alice = await createCredential('alice', { name: 'Synthetic test', scopes: SCOPES, expiresInDays: 7 })
    const bob = await createCredential('bob', { name: 'Synthetic test', scopes: ['projects:read'], expiresInDays: 1 })
    const makeProject = (owner: string) => createProject(owner, parseProjectCreate({ title: `${owner} private`,
      nodes: [{ id: 'gen1', type: 'generator', x: 0, y: 0, draft: { mode: 'image', modelId: 'seedream-5-pro', prompt: 'Private prompt',
        aspect: '1:1', count: 1, imageQuality: '1k', videoQuality: '720p', durationS: 5, trial: false, referenceId: null } }],
      edges: [], viewport: { x: 0, y: 0, scale: 1 }, clientMutationId: randomUUID() }))
    const aProject = await makeProject('alice'), bProject = await makeProject('bob')
    const aAsset = randomUUID(), bAsset = randomUUID()
    for (const [id, owner] of [[aAsset, 'alice'], [bAsset, 'bob']]) await db`INSERT INTO assets(id, owner_id, name, kind, mime_type, width, height, size_bytes, source_key, sha256)
      VALUES (${id!}, ${owner!}, 'private asset', 'upload', 'image/png', 1, 1, 10, ${`private/${owner}/secret.png`}, ${'0'.repeat(64)})`
    server.listen(0, '127.0.0.1'); await once(server, 'listening')
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
    const req = (path: string, token = alice.token, method = 'GET', body?: unknown) => fetch(`${base}/api/v1/${path}`, {
      method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    await t.test('hash-only storage, one-time reveal, expiry bounds and owner-scoped lifecycle', async () => {
      const [row] = await db`SELECT * FROM developer_credentials WHERE id = ${alice.credential.id}`
      assert.equal(row!.token_hash.length, 64)
      assert.ok(!JSON.stringify(row).includes(alice.token))
      assert.ok(!JSON.stringify(await listCredentials('alice')).includes('token_hash'))
      assert.ok(!JSON.stringify(await listCredentials('alice')).includes(alice.token))
      await assert.rejects(revokeCredential('bob', alice.credential.id), { statusCode: 404 })
      for (const expiresInDays of [0, 91, 1.5]) await assert.rejects(createCredential('alice', { name: 'bad', scopes: SCOPES, expiresInDays }), { statusCode: 400 })
      await assert.rejects(createCredential('alice', { name: 'bad', scopes: ['generations:write'], expiresInDays: 1 }), { statusCode: 400 })
      assert.equal((await req('models')).status, 200)
    })
    await t.test('invalid, malformed and expired keys fail; cookies and query keys are not accepted', async () => {
      for (const token of ['', 'invalid', alice.token + 'x', alice.token.replace(/.$/, '!'), alice.token.slice(0, -1) + (alice.token.endsWith('a') ? 'b' : 'a')]) {
        assert.equal((await req('models', token)).status, 401)
      }
      assert.equal((await fetch(`${base}/api/v1/models?token=${alice.token}`, { headers: { cookie: `token=${alice.token}` } })).status, 401)
      await db`UPDATE developer_credentials SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE id = ${bob.credential.id}`
      assert.equal((await req('projects', bob.token)).status, 401)
    })
    await t.test('lists and quote enforce tenant boundaries, privacy, scopes and pagination', async () => {
      const response = await req('projects?limit=1')
      assert.equal(response.headers.get('cache-control'), 'private, no-store')
      const projects = await response.json()
      assert.equal(projects.items[0].id, aProject.id)
      assert.ok(!JSON.stringify(projects).includes('Private prompt'))
      const assets = await (await req('assets')).json()
      assert.equal(assets.items.length, 1)
      assert.equal(assets.items[0].id, aAsset)
      assert.ok(!JSON.stringify(assets).includes('secret.png'))
      assert.equal((await req('projects?limit=51')).status, 400)
      assert.equal((await req('projects?ownerId=bob')).status, 400)
      assert.equal((await req(`projects/${bProject.id}/generators`)).status, 404)
      const quoteInput = { generatorId: 'gen1', expectedRevision: 1 }
      assert.equal((await req(`projects/${bProject.id}/generation-quote`, alice.token, 'POST', quoteInput)).status, 404)
      assert.equal((await req(`projects/${aProject.id}/generation-quote`, alice.token, 'POST', { ...quoteInput, expectedRevision: 2 })).status, 409)
      const narrow = await createCredential('alice', { name: 'narrow', scopes: ['projects:read'], expiresInDays: 1 })
      assert.equal((await req('balance', narrow.token)).status, 403)
      assert.equal((await req(`projects/${aProject.id}/generation-quote`, narrow.token, 'POST', quoteInput)).status, 403)
      assert.equal((await req(`projects/${aProject.id}/generation-quote`, alice.token, 'POST', { padding: 'x'.repeat(1024) })).status, 413)
      const quote = await req(`projects/${aProject.id}/generation-quote`, alice.token, 'POST', quoteInput)
      assert.equal(quote.status, 200)
      assert.equal((await quote.json()).consumesTokens, false)
      assert.equal((await req('balance')).status, 200)
      const [ledger] = await db`SELECT count(*)::int AS count FROM token_ledger`
      assert.equal(ledger!.count, 0, 'Read balance/quote does not grant or reserve tokens')
      assert.equal((await req(`projects/${aProject.id}/generations`, alice.token, 'POST', {})).status, 404)
      assert.equal((await req(`assets/${aAsset}/file`)).status, 404)
    })
    await t.test('generator page and revision share one snapshot across concurrent saves and deletion', async () => {
      const project = await makeProject('alice')
      // A test-only view pauses revision evaluation after the reader has its snapshot.
      // The writer then commits before evaluation continues. The former two-query
      // implementation deterministically returned old revision + new/empty generators.
      const control = await db.reserve()
      const lockId = 482913
      await db`ALTER TABLE projects RENAME TO snapshot_projects`
      await db.unsafe(`CREATE FUNCTION pause_revision(value integer) RETURNS integer AS $$
        BEGIN PERFORM pg_advisory_xact_lock(${lockId}); RETURN value; END;
        $$ LANGUAGE plpgsql VOLATILE`)
      await db`CREATE VIEW projects AS SELECT id, owner_id, title, board, viewport,
        pause_revision(revision) AS revision, created_at, updated_at, deleted_at FROM snapshot_projects`
      try {
        for (const deleting of [false, true]) {
          await control`SELECT pg_advisory_lock(${lockId})`
          const pending = developerOperation('alice', 'GET', `projects/${project.id}/generators`, { limit: 1 })
            .then(result => ({ result }), error => ({ error }))
          try {
            const deadline = Date.now() + 5000
            for (;;) {
              const [waiting] = await db`SELECT EXISTS(SELECT 1 FROM pg_locks
                WHERE locktype = 'advisory' AND objid = ${lockId} AND NOT granted) AS blocked`
              if (waiting!.blocked) break
              assert.ok(Date.now() < deadline, 'Reader must reach the deterministic snapshot barrier')
              await new Promise(resolve => setTimeout(resolve, 10))
            }
            if (deleting) await db`UPDATE snapshot_projects SET deleted_at = now() WHERE id = ${project.id}`
            else await db`UPDATE snapshot_projects SET revision = revision + 1,
              board = jsonb_set(board, '{nodes,0,id}', '"gen2"') WHERE id = ${project.id}`
          } finally {
            await control`SELECT pg_advisory_unlock(${lockId})`
          }
          const outcome = await pending
          if ('error' in outcome) throw outcome.error
          assert.deepEqual(outcome.result, { revision: deleting ? 2 : 1, nextOffset: null,
            items: [{ id: deleting ? 'gen2' : 'gen1', modelId: 'seedream-5-pro', mode: 'image' }] })
        }
        await assert.rejects(developerOperation('alice', 'GET', `projects/${project.id}/generators`, {}), { statusCode: 404 })
        await db`UPDATE snapshot_projects SET deleted_at = NULL, board = '{"nodes":[],"edges":[]}'::jsonb WHERE id = ${project.id}`
        assert.deepEqual(await developerOperation('alice', 'GET', `projects/${project.id}/generators`, {}),
          { revision: 2, items: [], nextOffset: null })
        assert.deepEqual(await developerOperation('alice', 'GET', `projects/${aProject.id}/generators`, { offset: 1 }),
          { revision: 1, items: [], nextOffset: null })
      } finally {
        await control`SELECT pg_advisory_unlock_all()`
        control.release()
        await db`DROP VIEW projects`
        await db`ALTER TABLE snapshot_projects RENAME TO projects`
        await db`DROP FUNCTION pause_revision(integer)`
      }
    })
    await t.test('blocked account, current legal gate and NSFW policy are enforced without provider calls', async () => {
      await db`UPDATE app_users SET blocked_at = now() WHERE id = 'alice'`
      assert.equal((await req('models')).status, 403)
      await db`UPDATE app_users SET blocked_at = NULL WHERE id = 'alice'`
      process.env.VELA_LEGAL_PREVIEW_ENABLED = 'true'
      assert.equal((await req('projects')).status, 403)
      delete process.env.VELA_LEGAL_PREVIEW_ENABLED
      const models = await (await req('models')).json()
      assert.ok(!models.models.some((m: { id: string }) => m.id === 'h3-eros-max'))
      await db`UPDATE projects SET board = jsonb_set(board, '{nodes,0,draft,modelId}', '"h3-eros-max"') WHERE id = ${aProject.id}`
      assert.equal((await req(`projects/${aProject.id}/generation-quote`, alice.token, 'POST', { generatorId: 'gen1', expectedRevision: 1 })).status, 403)
    })
    await t.test('60/min limit is atomic across credentials and owners remain independent', async () => {
      const keys = await Promise.all([1, 2].map(n => createCredential('rate-owner', { name: `rate ${n}`, scopes: ['models:read'], expiresInDays: 1 })))
      const outcomes = await Promise.all(Array.from({ length: 65 }, (_, i) => authenticateCredential(keys[i % 2]!.token, 'models:read').then(() => 200, e => e.statusCode)))
      assert.equal(outcomes.filter(s => s === 200).length, 60)
      assert.equal(outcomes.filter(s => s === 429).length, 5)
      const limited = await req('models', keys[0]!.token)
      assert.equal(limited.status, 429); assert.equal(limited.headers.get('retry-after'), '60')
      assert.equal((await req('models')).status, 200)
      await db`UPDATE developer_api_usage SET window_start = now() - interval '2 minutes' WHERE owner_id = 'rate-owner'`
      assert.equal((await req('models', keys[0]!.token)).status, 200)
    })
    await t.test('concurrent issuance cannot exceed the active credential cap', async () => {
      const outcomes = await Promise.all(Array.from({ length: 12 }, (_, n) => createCredential('cap-owner', {
        name: `cap ${n}`, scopes: ['models:read'], expiresInDays: 1,
      }).then(() => 200, e => e.statusCode)))
      assert.equal(outcomes.filter(s => s === 200).length, 10)
      assert.equal(outcomes.filter(s => s === 429).length, 2)
    })
    await t.test('revocation denies the next request and no local identity/API key can manage credentials', async () => {
      await revokeCredential('alice', alice.credential.id)
      await revokeCredential('alice', alice.credential.id)
      assert.equal((await req('models')).status, 401)
      for (const method of ['GET', 'POST', 'DELETE']) {
        const response = await fetch(`${base}/api/developer/credentials${method === 'DELETE' ? `/${alice.credential.id}` : ''}`, {
          method, headers: { authorization: `Bearer ${alice.token}`, 'content-type': 'application/json' }, ...(method === 'POST' ? { body: '{}' } : {}),
        })
        assert.equal(response.status, 403)
      }
      process.env.VELA_AUTH_MODE = 'clerk'
      delete process.env.CLERK_SECRET_KEY
      assert.equal((await fetch(`${base}/api/developer/credentials`, { headers: { authorization: `Bearer ${alice.token}` } })).status, 503)
    })
    await t.test('disabled and production API are hidden; Host cannot be spoofed via forwarded headers', async () => {
      delete process.env.VELA_DEVELOPER_API_ENABLED
      assert.equal((await req('models')).status, 404)
      process.env.VELA_DEVELOPER_API_ENABLED = 'true'
      process.env.NODE_ENV = 'production'
      assert.equal((await req('models')).status, 404)
      process.env.NODE_ENV = 'test'
      const status = await new Promise<number>((resolve, reject) => {
        const request = httpRequest(`${base}/api/v1/models`, { headers: { host: 'evil.example', 'x-forwarded-host': 'localhost' } }, response => { response.resume(); resolve(response.statusCode!) })
        request.on('error', reject); request.end()
      })
      assert.equal(status, 404)
    })
  } finally {
    server.close(); await closeDb()
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`; await admin.end()
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]
    Object.assign(process.env, saved)
  }
})
