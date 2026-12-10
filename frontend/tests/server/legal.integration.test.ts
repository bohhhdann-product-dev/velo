import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import postgres from 'postgres'
import { createApp, createRouter, defineEventHandler, toNodeListener } from 'h3'
import { migrate } from '../../scripts/migrate.mjs'
import { LEGAL_RELEASE, type LegalRelease } from '../../app/entities/legal/release'
import { closeDb, getDb } from '../../server/utils/db'
import { requireUser } from '../../server/utils/auth'
import { describeLegalUserAgent } from '../../server/utils/legal-context'
import { acceptLegalRelease, assertLegalAcceptance, getLegalHistory, getLegalSnapshot, getLegalSnapshotJson, getLegalStatus, legalReleaseDescriptor } from '../../server/services/legal'
import statusRoute from '../../server/api/legal/acceptance.get'
import acceptRoute from '../../server/api/legal/acceptance.post'
import snapshotRoute from '../../server/api/legal/releases/[hash].get'
import historyRoute from '../../server/api/admin/users/[id]/legal.get'

const databaseUrl = process.env.VELA_TEST_DATABASE_URL
test('legal acceptance: archived evidence, server identity, replay, strict validation and effective gates', {
  skip: !databaseUrl && 'Set VELA_TEST_DATABASE_URL to a loopback PostgreSQL database',
}, async t => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_legal_test_${randomUUID().replaceAll('-', '')}`
  const dbAdmin = postgres(url.toString(), { max: 1, onnotice: () => {} })
  const env = { ...process.env }
  const app = createApp({ debug: false })
  const router = createRouter()
  router.get('/api/legal/acceptance', statusRoute)
  router.post('/api/legal/acceptance', acceptRoute)
  router.get('/api/legal/releases/:hash', snapshotRoute)
  router.get('/api/admin/users/:id/legal', historyRoute)
  router.get('/api/private', defineEventHandler(event => requireUser(event)))
  app.use(router)
  const server = createServer(toNodeListener(app))
  try {
    await dbAdmin`CREATE SCHEMA ${dbAdmin(schema)}`
    url.searchParams.set('search_path', schema)
    process.env.DATABASE_URL = url.toString()
    process.env.NODE_ENV = 'test'
    process.env.VELA_ALLOWED_ORIGINS = 'http://localhost:3000'
    process.env.VELA_AUTH_MODE = 'local'
    process.env.VELA_LOCAL_AUTH_TOKEN = 'synthetic-legal-test-token-never-used-outside-tests'
    process.env.VELA_LOCAL_USER_ID = 'alice'
    process.env.VELA_ADMIN_USER_IDS = 'legal-admin'
    delete process.env.VELA_LEGAL_PREVIEW_ENABLED
    await migrate(process.env.DATABASE_URL)
    const db = getDb()
    await db`INSERT INTO app_users(id) VALUES ('alice'), ('bob'), ('legal-admin'), ('history-user'), ('blocked')`
    await db`UPDATE app_users SET blocked_at = now() WHERE id = 'blocked'`
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
    const headers = { authorization: `Bearer ${process.env.VELA_LOCAL_AUTH_TOKEN}`, 'content-type': 'application/json' }
    const request = (path: string, method = 'GET', body?: unknown, extra: Record<string, string> = {}) => fetch(`${base}${path}`, {
      method, headers: { ...headers, ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const descriptor = legalReleaseDescriptor()
    const input = { version: LEGAL_RELEASE.version, contentHash: descriptor.contentHash, accepted: true as const }
    const context = { ipAddress: '192.0.2.10', ipSource: 'socket' as const, ...describeLegalUserAgent('Synthetic test fixture') }

    await t.test('login/read never accepts, unflagged drafts do not gate, review endpoint remains available', async () => {
      assert.equal((await fetch(`${base}/api/legal/acceptance`)).status, 401)
      assert.equal((await request('/api/private')).status, 200)
      const status = await request('/api/legal/acceptance')
      assert.equal(status.status, 200)
      assert.equal(status.headers.get('cache-control'), 'private, no-store')
      assert.deepEqual(await status.json(), { required: false, mode: null, release: descriptor.dto, acceptedAt: null })
      assert.equal((await request('/api/legal/acceptance', 'POST', input)).status, 409)
      const [count] = await db`SELECT count(*)::int AS count FROM legal_acceptances`
      assert.equal(count!.count, 0)
      process.env.VELA_LEGAL_PREVIEW_ENABLED = 'true'
      const gated = await request('/api/private')
      assert.equal(gated.status, 403)
      assert.equal((await gated.json()).data.code, 'legal_acceptance_required')
      const review = await request('/api/legal/acceptance')
      assert.equal(review.status, 200)
      assert.equal((await review.json()).mode, 'draft_acknowledgement')
    })

    await t.test('strict input rejects fabricated user/time/IP/mode, stale content, false consent and bad origins', async () => {
      for (const body of [{ ...input, accepted: false }, { ...input, accepted: 1 }, { ...input, userId: 'bob' },
        { ...input, acceptedAt: '2020-01-01' }, { ...input, ipAddress: '203.0.113.1' }, { ...input, mode: 'terms_acceptance' },
        { version: input.version, contentHash: input.contentHash }]) {
        assert.equal((await request('/api/legal/acceptance', 'POST', body)).status, 400)
      }
      for (const body of [{ ...input, version: 'stale' }, { ...input, contentHash: '0'.repeat(64) }]) {
        const response = await request('/api/legal/acceptance', 'POST', body)
        assert.equal(response.status, 409)
        assert.equal((await response.json()).data.code, 'legal_release_changed')
      }
      assert.equal((await request('/api/legal/acceptance', 'POST', input, { origin: 'https://evil.example' })).status, 403)
      assert.equal((await request('/api/legal/acceptance', 'POST', input, { 'sec-fetch-site': 'cross-site' })).status, 403)
      const [count] = await db`SELECT count(*)::int AS count FROM legal_acceptances`
      assert.equal(count!.count, 0)
    })

    await t.test('explicit click stores server time/socket evidence once and immediately unlocks only that user', async () => {
      const started = Date.now()
      const response = await request('/api/legal/acceptance', 'POST', input, {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36',
        'x-forwarded-for': '203.0.113.66', 'x-real-ip': '203.0.113.67', forwarded: 'for=203.0.113.68',
      })
      assert.equal(response.status, 200)
      const status = await response.json()
      assert.equal(status.required, false)
      assert.equal(status.mode, 'draft_acknowledgement')
      assert.ok(Date.parse(status.acceptedAt) >= started - 1000 && Date.parse(status.acceptedAt) <= Date.now() + 1000)
      const [first] = await db`SELECT *, host(ip_address) AS ip FROM legal_acceptances WHERE user_id = 'alice'`
      assert.equal(first!.ip, '127.0.0.1')
      assert.equal(first!.ip_source, 'socket')
      assert.equal(first!.browser, 'Chrome')
      assert.equal(first!.os, 'Windows')
      assert.equal(first!.device_type, 'desktop')
      const results = await Promise.all(Array.from({ length: 12 }, (_, n) => request('/api/legal/acceptance', 'POST', input, { 'user-agent': `Retry-${n}` })))
      assert.ok(results.every(result => result.status === 200))
      for (const result of results) assert.equal((await result.json()).acceptedAt, status.acceptedAt)
      const rows = await db`SELECT * FROM legal_acceptances WHERE user_id = 'alice'`
      assert.equal(rows.length, 1)
      assert.equal(rows[0]!.user_agent, first!.user_agent)
      assert.equal(rows[0]!.id, first!.id)
      assert.equal((await request('/api/private')).status, 200)
      process.env.VELA_LOCAL_USER_ID = 'bob'
      assert.equal((await request('/api/private')).status, 403)
      assert.equal((await request('/api/legal/acceptance', 'POST', input)).status, 200)
      assert.equal((await request('/api/private')).status, 200)
      process.env.VELA_LOCAL_USER_ID = 'alice'
    })

    await t.test('first concurrent submissions have one immutable winner', async () => {
      const results = await Promise.all(Array.from({ length: 12 }, (_, n) => acceptLegalRelease('history-user', input,
        { ...context, ...describeLegalUserAgent(`Racing-UA-${n}`) })))
      assert.equal(new Set(results.map(result => result.acceptedAt)).size, 1)
      const rows = await db`SELECT * FROM legal_acceptances WHERE user_id = 'history-user'`
      assert.equal(rows.length, 1)
      assert.match(rows[0]!.user_agent, /^Racing-UA-\d+$/)
    })

    await t.test('public archive has exact hash-verifiable content and never includes acceptance evidence', async () => {
      const response = await fetch(`${base}/api/legal/releases/${input.contentHash}`)
      assert.equal(response.status, 200)
      assert.match(response.headers.get('cache-control') ?? '', /immutable/)
      assert.equal(response.headers.get('etag'), `"${input.contentHash}"`)
      const responseBytes = await response.text()
      assert.equal(createHash('sha256').update(responseBytes).digest('hex'), input.contentHash, 'HTTP archive bytes match the frozen snapshot')
      assert.equal(responseBytes, await getLegalSnapshotJson(input.contentHash), 'The route sends archived bytes, without a framework JSON serializer')
      const archived = JSON.parse(responseBytes)
      assert.deepEqual(archived, LEGAL_RELEASE)
      assert.equal(createHash('sha256').update(JSON.stringify(archived)).digest('hex'), input.contentHash)
      assert.equal('userId' in archived, false)
      assert.equal('ipAddress' in archived, false)
      assert.equal((await fetch(`${base}/api/legal/releases/${'a'.repeat(64)}`)).status, 404)
      assert.equal((await fetch(`${base}/api/legal/releases/not-a-hash`)).status, 404)
    })

    await t.test('admin history cannot be read by other users, forged admins or unknown targets', async () => {
      process.env.VELA_LOCAL_USER_ID = 'bob'
      const denied = await request('/api/admin/users/alice/legal')
      assert.equal(denied.status, 403)
      assert.equal((await denied.json()).data.code, 'not_admin')
      await assert.rejects(getLegalHistory('bob', 'alice'), { statusCode: 403 })
      process.env.VELA_LOCAL_USER_ID = 'legal-admin'
      assert.equal((await request('/api/legal/acceptance', 'POST', input)).status, 200)
      const allowed = await request('/api/admin/users/alice/legal')
      assert.equal(allowed.status, 200)
      assert.equal(allowed.headers.get('cache-control'), 'private, no-store')
      const body = await allowed.json()
      assert.equal(body.acceptances.length, 1)
      assert.equal(body.acceptances[0].userId, 'alice')
      assert.equal(body.acceptances[0].statement, LEGAL_RELEASE.statement)
      assert.equal(body.acceptances[0].contentHash, descriptor.contentHash)
      assert.equal(body.truncated, false)
      assert.equal((await request('/api/admin/users/missing-user/legal')).status, 404)
      process.env.VELA_ADMIN_USER_IDS = ''
      assert.equal((await request('/api/admin/users/alice/legal')).status, 403, 'Revocation takes effect without relogin')
      process.env.VELA_ADMIN_USER_IDS = 'legal-admin'
      process.env.VELA_LOCAL_USER_ID = 'blocked'
      assert.equal((await request('/api/legal/acceptance')).status, 403)
      assert.equal((await request('/api/legal/acceptance', 'POST', input)).status, 403)
      process.env.VELA_LOCAL_USER_ID = 'alice'
    })

    await t.test('version reuse cannot replace archived content and database evidence is append-only', async () => {
      await assert.rejects(getLegalStatus('alice', { ...LEGAL_RELEASE, statement: 'Changed without a version bump' }), { statusCode: 503, data: { code: 'legal_release_conflict' } })
      assert.deepEqual(await getLegalSnapshot(input.contentHash), LEGAL_RELEASE)
      await assert.rejects(db`UPDATE legal_releases SET acceptance_statement = 'rewritten'`)
      await assert.rejects(db`DELETE FROM legal_releases`)
      await assert.rejects(db`TRUNCATE legal_releases CASCADE`)
      await assert.rejects(db`UPDATE legal_acceptances SET accepted_at = '2000-01-01'`)
      await assert.rejects(db`DELETE FROM legal_acceptances`)
      await assert.rejects(db`TRUNCATE legal_acceptances`)
      const bad = { ...LEGAL_RELEASE, version: 'bad-hash-fixture' }
      await assert.rejects(db`INSERT INTO legal_releases(id, version, content_hash, status, effective_at, locale, acceptance_statement, snapshot_json)
        VALUES (${randomUUID()}, ${bad.version}, ${'0'.repeat(64)}, 'draft', NULL, 'en', ${bad.statement}, ${JSON.stringify(bad)})`, { code: '23514' })
    })

    await t.test('published releases require their own explicit acceptance; draft acknowledgements never convert', async () => {
      process.env.NODE_ENV = 'production'
      assert.equal((await getLegalStatus('alice')).required, false)
      assert.equal((await getLegalStatus('alice')).mode, null)
      await assert.rejects(acceptLegalRelease('alice', input, context), { statusCode: 409, data: { code: 'legal_acceptance_unavailable' } })
      const published: LegalRelease = { ...LEGAL_RELEASE, version: 'synthetic-published-v1', status: 'published',
        effectiveAt: '2020-01-01T00:00:00.000Z', statement: 'Synthetic test terms agreement, not a real user acceptance.' }
      const publishedInput = { version: published.version, contentHash: legalReleaseDescriptor(published).contentHash, accepted: true as const }
      const status = await getLegalStatus('alice', published)
      assert.equal(status.required, true)
      assert.equal(status.acceptedAt, null)
      await assert.rejects(assertLegalAcceptance('alice', published), { statusCode: 403, data: { code: 'legal_acceptance_required' } })
      const accepted = await acceptLegalRelease('alice', publishedInput, context, published)
      assert.equal(accepted.mode, 'terms_acceptance')
      assert.equal(accepted.required, false)
      await assertLegalAcceptance('alice', published)
      const next = { ...published, version: 'synthetic-published-v2', statement: 'New synthetic statement requires another agreement.' }
      await assert.rejects(assertLegalAcceptance('alice', next), { statusCode: 403 })
      await assert.rejects(acceptLegalRelease('alice', publishedInput, context, next), { statusCode: 409 })
      const future = { ...published, version: 'synthetic-future', effectiveAt: '2999-01-01T00:00:00.000Z' }
      await assert.rejects(getLegalStatus('alice', future), { statusCode: 503 })
      await assert.rejects(assertLegalAcceptance('alice', future), { statusCode: 503 })
      const history = await getLegalHistory('legal-admin', 'alice')
      assert.deepEqual(new Set(history.acceptances.map(entry => entry.mode)), new Set(['draft_acknowledgement', 'terms_acceptance']))
      process.env.NODE_ENV = 'test'
    })

    await t.test('history is bounded and signals truncation rather than hiding incomplete evidence', async () => {
      const documents = Object.fromEntries(Object.entries(LEGAL_RELEASE.documents).map(([id, doc]) => [id, { title: doc.title, summary: 'Synthetic fixture', sections: [] }])) as LegalRelease['documents']
      for (let n = 0; n < 100; n++) {
        const release: LegalRelease = { ...LEGAL_RELEASE, documents, version: `synthetic-history-${n}`, statement: 'Synthetic isolated test acknowledgement.' }
        await acceptLegalRelease('history-user', { version: release.version, contentHash: legalReleaseDescriptor(release).contentHash, accepted: true }, context, release)
      }
      const history = await getLegalHistory('legal-admin', 'history-user')
      assert.equal(history.acceptances.length, 100)
      assert.equal(history.truncated, true)
    })
  } finally {
    if (server.listening) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    await closeDb()
    await dbAdmin`DROP SCHEMA IF EXISTS ${dbAdmin(schema)} CASCADE`
    await dbAdmin.end()
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key]
    Object.assign(process.env, env)
  }
})
