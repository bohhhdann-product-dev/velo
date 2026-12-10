import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { createServer, request as httpRequest } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import postgres from 'postgres'
import sharp from 'sharp'
import { createApp, createRouter, defineEventHandler, toNodeListener } from 'h3'
import statusHandler from '../../server/api/identity/verification/index.get'
import startHandler from '../../server/api/identity/verification/sessions/index.post'
import completeHandler from '../../server/api/identity/verification/sessions/[id]/mock-complete.post'
import createCharacterHandler from '../../server/api/characters/index.post'
import { migrate } from '../../scripts/migrate.mjs'
import { getDb, closeDb } from '../../server/utils/db'
import { getIdentityVerification, startIdentityVerification, completeMockIdentityVerification } from '../../server/services/identity-verification'
import { createCharacter, updateCharacter, deleteCharacter, getCharacter, approveCharacter, buildCharacterSheet, publishCharacter } from '../../server/services/characters'
import { uploadImage, ownedAsset } from '../../server/services/media'
import { createProject, updateProject } from '../../server/services/projects'
import { parseProjectCreate, parseProjectUpdate } from '../../server/utils/project-validation'
import { createGeneration } from '../../server/services/generations'
import { runGenerationWorkerOnce } from '../../server/services/generation/worker'
import type { GenerationProvider } from '../../server/services/generation/provider'
import { getWallet } from '../../server/services/billing'
import { createModelArkMediaFixture } from '../fixtures/modelark-media'

const databaseUrl = process.env.VELA_TEST_DATABASE_URL
test('account KYC: mock HTTP boundary, one approval, immutable character origin and pre-payment enforcement', { skip: !databaseUrl }, async t => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_kyc_${randomUUID().replaceAll('-', '')}`, env = { ...process.env }
  const admin = postgres(url.toString(), { onnotice: () => {} }), dir = await mkdtemp(join(tmpdir(), 'vela-kyc-'))
  const app = createApp({ debug: false })
  app.use(defineEventHandler(event => {
    // Test-only transport fixture, never part of application ingress.
    if (event.node.req.headers['x-test-remote-peer']) Object.defineProperty(event.node.req.socket, 'remoteAddress', { value: '203.0.113.8' })
  }))
  app.use(createRouter().get('/api/identity/verification', statusHandler)
    .post('/api/identity/verification/sessions', startHandler)
    .post('/api/identity/verification/sessions/:id/mock-complete', completeHandler)
    .post('/api/characters', createCharacterHandler))
  const server = createServer(toNodeListener(app))
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`; url.searchParams.set('search_path', schema)
    Object.assign(process.env, { DATABASE_URL: url.toString(), NODE_ENV: 'test', VELA_KYC_MODE: 'mock',
      VELA_AUTH_MODE: 'local', VELA_LOCAL_AUTH_TOKEN: 'identity-test-token-never-external-123456', VELA_LOCAL_USER_ID: 'alice',
      VELA_STORAGE_DRIVER: 'local', VELA_STORAGE_DIR: dir, ARK_API_KEY: 'synthetic-key-never-sent', VELA_GENERATION_ENABLED: 'true' })
    delete process.env.VELA_LEGAL_PREVIEW_ENABLED; delete process.env.VELA_KYC_MOCK_RESULT; delete process.env.NITRO_DEV_WORKER_ID
    await migrate(process.env.DATABASE_URL); const db = getDb()
    await db`INSERT INTO app_users(id) VALUES ('alice'), ('bob'), ('declined'), ('legacy')`
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
    process.env.VELA_ALLOWED_ORIGINS = origin
    const call = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const response = await fetch(origin + path, { method: body === undefined ? 'GET' : 'POST', headers: {
        authorization: `Bearer ${process.env.VELA_LOCAL_AUTH_TOKEN}`, 'content-type': 'application/json', connection: 'close', ...headers,
      }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
      return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') }
    }
    const path = '/api/identity/verification', start = `${path}/sessions`, key = () => ({ clientMutationId: randomUUID() })
    await t.test('HTTP requires identity, active account, legal acceptance, origin and genuine loopback', async () => {
      assert.equal((await call(path, undefined, { authorization: '' })).status, 401)
      assert.equal((await call(start, key(), { origin: 'https://elsewhere.example' })).status, 403)
      assert.equal((await call(start, key(), { 'x-test-remote-peer': '1', 'x-forwarded-for': '127.0.0.1' })).status, 404)
      const badHost = await new Promise<number>((resolve, reject) => {
        const request = httpRequest(`${origin}${start}`, { method: 'POST', headers: { host: 'external.example', 'x-forwarded-host': '127.0.0.1', 'content-type': 'application/json' } }, response => {
          response.resume(); response.on('end', () => resolve(response.statusCode!))
        }); request.on('error', reject); request.end(JSON.stringify(key()))
      })
      assert.equal(badHost, 404)
      process.env.VELA_LEGAL_PREVIEW_ENABLED = 'true'
      assert.equal((await call(start, key())).body.data.code, 'legal_acceptance_required')
      delete process.env.VELA_LEGAL_PREVIEW_ENABLED
      await db`UPDATE app_users SET blocked_at = now() WHERE id = 'alice'`
      assert.equal((await call(path)).body.data.code, 'account_blocked')
      await db`UPDATE app_users SET blocked_at = NULL WHERE id = 'alice'`
      assert.equal((await call(start, { ...key(), ownerId: 'bob', status: 'approved' })).status, 400)
      assert.equal((await call(path)).body.verification.status, 'not_started')
      assert.equal((await call(path)).cache, 'private, no-store')
      assert.equal((await call('/api/characters', { ...key(), kind: 'real' })).body.data.code, 'identity_verification_required')
    })
    let session = '', approvedAt = 0
    const originalStart = key()
    await t.test('concurrent starts and server-confirmed completion create one workflow and one approval', async () => {
      const responses = await Promise.all([call(start, originalStart), call(start, key()), call(start, originalStart)])
      session = responses[0]!.body.verification.sessionId
      assert.ok(session); assert.ok(responses.every(r => r.status === 200 && r.body.verification.sessionId === session))
      assert.equal(responses[0]!.body.verification.canCreateReal, false)
      const complete = `${start}/${session}/mock-complete`
      assert.equal((await call(complete, { ...key(), status: 'approved' })).status, 400)
      process.env.VELA_LOCAL_USER_ID = 'bob'
      assert.equal((await call(complete, key())).status, 404)
      process.env.VELA_LOCAL_USER_ID = 'alice'
      const finished = await Promise.all([call(complete, key()), call(complete, key())])
      approvedAt = finished[0]!.body.verification.approvedAt
      assert.ok(finished.every(r => r.body.verification.canCreateReal && r.body.verification.approvedAt === approvedAt))
      assert.equal(finished[0]!.body.verification.provider, 'mock')
      assert.equal(finished[0]!.body.verification.emulatedProvider, 'kycaid')
      assert.equal((await call(start, originalStart)).body.verification.status, 'approved', 'Lost pending reply cannot regress current approval')
      assert.equal((await call(start, key())).body.verification.sessionId, session)
      assert.equal((await db`SELECT count(*)::int AS n FROM identity_verification_events WHERE owner_id = 'alice'`)[0]!.n, 2)
    })
    await t.test('declined retry reuses applicant, old sessions cannot complete, production ignores stored mock approval', async () => {
      process.env.VELA_KYC_MOCK_RESULT = 'rejected'
      const a = await startIdentityVerification('declined', key())
      const denied = await completeMockIdentityVerification('declined', a.sessionId!, key())
      assert.equal(denied.status, 'rejected'); assert.equal(denied.canCreateReal, false)
      const [before] = await db`SELECT provider_applicant_id FROM identity_verifications WHERE owner_id = 'declined'`
      const b = await startIdentityVerification('declined', key()); assert.notEqual(a.sessionId, b.sessionId)
      assert.equal((await db`SELECT provider_applicant_id FROM identity_verifications WHERE owner_id = 'declined'`)[0]!.provider_applicant_id, before!.provider_applicant_id)
      await assert.rejects(completeMockIdentityVerification('declined', a.sessionId!, key()), { statusCode: 404 })
      delete process.env.VELA_KYC_MOCK_RESULT
      process.env.NODE_ENV = 'production'
      const unavailable = await getIdentityVerification('alice')
      assert.equal(unavailable.status, 'approved'); assert.equal(unavailable.mode, 'unavailable'); assert.equal(unavailable.canCreateReal, false)
      assert.equal((await call(`${start}/${session}/mock-complete`, key())).status, 404)
      await assert.rejects(createCharacter('alice', { ...key(), kind: 'real' }), { statusCode: 403 })
      process.env.NODE_ENV = 'test'
    })
    const bytes = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#ac7054' } }).png().toBuffer()
    const photo = await uploadImage('alice', bytes, 'image/png', 'Synthetic test photo')
    let real: any, ai: any
    const edit = (c: any, overrides: any = {}) => ({ ...key(), expectedRevision: c.storageRevision,
      character: { ...c, face: { photos: { front: { assetId: photo.id } }, notes: '' }, body: { photos: {}, notes: '' }, ...overrides } })
    await t.test('real approval is reusable and AI kind/declaration cannot relabel known real assets', async () => {
      real = await createCharacter('alice', { ...key(), name: 'Real', handle: 'real', kind: 'real' })
      await createCharacter('alice', { ...key(), name: 'Second', handle: 'second', kind: 'real' })
      assert.equal((await getIdentityVerification('alice')).approvedAt, approvedAt)
      await assert.rejects(createCharacter('bob', { ...key(), kind: 'ai' }), { statusCode: 400, data: { code: 'ai_declaration_required' } })
      const fictional = await createCharacter('bob', { ...key(), kind: 'ai', aiDeclarationAccepted: true })
      assert.equal(fictional.kind, 'ai'); assert.equal(fictional.provenance, 'declared_ai')
      real = await updateCharacter('alice', real.id, edit(real))
      assert.equal((await ownedAsset(db, 'alice', photo.id)).character_provenance, 'real_person')
      ai = await createCharacter('alice', { ...key(), name: 'Fictional', kind: 'ai', aiDeclarationAccepted: true })
      await assert.rejects(updateCharacter('alice', ai.id, edit(ai)), { statusCode: 400, data: { code: 'real_reference_not_allowed' } })
      await assert.rejects(updateCharacter('alice', real.id, edit(real, { kind: 'ai', provenance: 'declared_ai' })), { statusCode: 400, data: { code: 'character_kind_immutable' } })
      process.env.VELA_KYC_MODE = 'disabled'
      await assert.rejects(updateCharacter('alice', real.id, edit(real)), { statusCode: 403 })
      await assert.rejects(approveCharacter('alice', real.id, { ...key(), expectedRevision: real.storageRevision, stage: 'face' }), { statusCode: 403 })
      await assert.rejects(buildCharacterSheet('alice', real.id, { ...key(), expectedRevision: real.storageRevision }), { statusCode: 403 })
      await assert.rejects(publishCharacter('alice', real.id, { ...key(), expectedRevision: real.storageRevision }), { statusCode: 403 })
      assert.equal((await getCharacter('alice', real.id)).kind, 'real', 'Reading remains available')
      await deleteCharacter('alice', real.id, { ...key(), expectedRevision: real.storageRevision })
      await assert.rejects(updateCharacter('alice', ai.id, edit(ai)), { statusCode: 400, data: { code: 'real_reference_not_allowed' } }, 'Deleting a real character does not remove provenance')
      process.env.VELA_KYC_MODE = 'mock'
    })
    await t.test('real reference admission and queued dispatch stop before payment, running tasks still ingest', async () => {
      const project = await createProject('alice', parseProjectCreate({ ...key(), title: 'Identity gate',
        nodes: [{ id: 'reference', type: 'reference', x: 0, y: 0, name: 'Photo', assetId: photo.id, assetKind: 'image' },
          { id: 'generator', type: 'generator', x: 300, y: 0, draft: { modelId: 'seedream-5-pro', mode: 'image', prompt: 'Fictional landscape',
            aspect: '1:1', imageQuality: '1k', videoQuality: '480p', durationS: 4, count: 1, trial: false, referenceId: null } }],
        edges: [{ id: 'edge', from: 'reference', to: 'generator' }], viewport: { x: 0, y: 0, scale: 1 } }))
      const request = () => ({ generatorId: 'generator', expectedRevision: project.revision, clientMutationId: randomUUID() })
      process.env.VELA_KYC_MODE = 'disabled'; const balance = await getWallet('alice')
      await assert.rejects(createGeneration('alice', project.id, request()), { statusCode: 403, data: { code: 'identity_verification_required' } })
      assert.deepEqual(await getWallet('alice'), balance)
      const saved = await updateProject('alice', project.id, parseProjectUpdate({ ...key(), expectedRevision: project.revision, title: project.title,
        nodes: project.nodes.map(n => { if(n.type!=='reference') return n; const { url, ...stored }=n; return stored }), edges: project.edges, viewport: { x: 10, y: 0, scale: 1 } }))
      project.revision = saved.revision
      process.env.VELA_KYC_MODE = 'mock'
      const queued = await createGeneration('alice', project.id, request())
      let starts = 0, polls = 0
      const media = await createModelArkMediaFixture(t, { '/result.png': bytes })
      const provider: GenerationProvider = { async image() { throw new Error('Unexpected sync submit') },
        async startImage() { starts++; return 'synthetic-identity-task' }, async video() { throw new Error('Unexpected video submit') },
        async poll() { polls++; return { status: 'succeeded', output: { mode: 'image', url: media.url('/result.png') } } } }
      process.env.VELA_KYC_MODE = 'disabled'
      await runGenerationWorkerOnce(provider)
      assert.equal(starts, 0); assert.equal((await getWallet('alice')).reservedTokens, 0)
      assert.equal((await db`SELECT error_code FROM generation_takes WHERE generation_id = ${queued.generation.id}`)[0]!.error_code, 'identity_verification_required')
      process.env.VELA_KYC_MODE = 'mock'
      project.revision = queued.project.revision
      const running = await createGeneration('alice', project.id, request())
      await runGenerationWorkerOnce(provider); assert.equal(starts, 1)
      process.env.VELA_KYC_MODE = 'disabled'
      await db`UPDATE generation_takes SET next_attempt_at = now() WHERE generation_id = ${running.generation.id}`
      await runGenerationWorkerOnce(provider); assert.equal(starts, 1); assert.equal(polls, 1)
      const [done] = await db`SELECT t.status, a.character_provenance FROM generation_takes t JOIN assets a ON a.id = t.output_asset_id WHERE t.generation_id = ${running.generation.id}`
      assert.equal(done!.status, 'done'); assert.equal(done!.character_provenance, 'real_person')
      process.env.VELA_KYC_MODE = 'mock'
    })
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
    await closeDb(); await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`; await admin.end(); await rm(dir, { recursive: true, force: true })
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key]; Object.assign(process.env, env)
  }
})

test('identity migration backfills legacy nested outputs and every audio version without approving users', { skip: !databaseUrl }, async () => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_kyc_migration_${randomUUID().replaceAll('-', '')}`, env = { ...process.env }
  const admin = postgres(url.toString(), { onnotice: () => {} })
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`; url.searchParams.set('search_path', schema); process.env.DATABASE_URL = url.toString()
    await migrate(process.env.DATABASE_URL); const db = getDb()
    // Build the exact pre-025 schema in this disposable test only, then replay the real migration.
    await db`DROP TABLE identity_verification_events, identity_verifications`
    await db`ALTER TABLE assets DROP COLUMN character_provenance`
    await db`DELETE FROM schema_migrations WHERE name = '025_identity_verification.sql'`
    await db`INSERT INTO app_users(id) VALUES ('legacy-owner')`
    await db`INSERT INTO projects(id,owner_id,title,board,viewport) VALUES ('old-p','legacy-owner','Old project','{"nodes":[],"edges":[]}','{}')`
    const asset = async (kind: string) => {
      const id = randomUUID()
      await db`INSERT INTO assets(id,owner_id,name,kind,mime_type,size_bytes,width,height,source_key,preview_key,sha256)
        VALUES (${id},'legacy-owner','Synthetic legacy fixture',${kind},${kind === 'generated_video' ? 'video/mp4' : 'image/webp'},10,32,32,${`s/${id}`},${`p/${id}`},${id})`
      return id
    }
    const photo = await asset('upload'), sheet = await asset('sheet'), image = await asset('generated_image'),
      originalVideo = await asset('generated_video'), currentAudio = await asset('generated_video'), olderAudio = await asset('generated_video'),
      descendant = await asset('generated_image'), unrelated = await asset('upload'), version = randomUUID()
    const document = { name: 'Legacy real', handle: 'legacy', face: { photos: { front: { assetId: photo } } }, body: { photos: {} }, sheetAssetId: sheet }
    await db`INSERT INTO characters(id,owner_id,document,deleted_at) VALUES ('legacy-char','legacy-owner',${db.json(document)},now())`
    await db`INSERT INTO character_versions(id,character_id,owner_id,sheet_asset_id,document,retired_at)
      VALUES (${version},'legacy-char','legacy-owner',${sheet},${db.json(document)},now())`
    const output = async (references: any[], target: string, mode = 'image') => {
      const generation = randomUUID(), take = randomUUID()
      await db`INSERT INTO generations(id,owner_id,project_id,generator_id,draft,manifest)
        VALUES (${generation},'legacy-owner','old-p',${generation},${db.json({ mode })},${db.json({ references })})`
      await db`INSERT INTO generation_takes(id,generation_id,status,output_asset_id) VALUES (${take},${generation},'done',${target})`
      return take
    }
    await output([{ characterVersionId: version }], image)
    const videoTake = await output([{ assetId: image }], currentAudio, 'video')
    await db`INSERT INTO take_audio_sources(take_id,original_asset_id,duration_ms) VALUES (${videoTake},${originalVideo},4000)`
    for (const target of [currentAudio, olderAudio]) await db`INSERT INTO take_audio_fixes(id,take_id,owner_id,request_id,fingerprint,script,provider_model,source_asset_id,duration_ms,status,price_tokens,token_state,output_asset_id,source_revision)
      VALUES (${randomUUID()},${videoTake},'legacy-owner',${randomUUID()},${randomUUID()},'Synthetic sound','fixture',${originalVideo},4000,'done',0,'spent',${target},0)`
    await output([{ assetId: olderAudio }], descendant)
    await migrate(process.env.DATABASE_URL)
    const classified = await db`SELECT id FROM assets WHERE character_provenance = 'real_person'`
    assert.deepEqual(new Set(classified.map(row => row.id)), new Set([photo, sheet, image, originalVideo, currentAudio, olderAudio, descendant]))
    assert.equal((await db`SELECT character_provenance FROM assets WHERE id = ${unrelated}`)[0]!.character_provenance, null)
    assert.equal((await db`SELECT count(*)::int AS n FROM identity_verifications`)[0]!.n, 0, 'Backfill must not approve any user')
  } finally {
    await closeDb(); await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`; await admin.end()
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key]; Object.assign(process.env, env)
  }
})
