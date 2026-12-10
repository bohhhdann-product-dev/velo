import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import postgres from 'postgres'
import sharp from 'sharp'
import { migrate } from '../../scripts/migrate.mjs'
import { closeDb, getDb } from '../../server/utils/db'
import { createProject } from '../../server/services/projects'
import { createGeneration, generationDto } from '../../server/services/generations'
import { runGenerationWorkerOnce } from '../../server/services/generation/worker'
import { ProviderFailure, type GenerationProvider } from '../../server/services/generation/provider'
import { parseProjectCreate } from '../../server/utils/project-validation'
import { ownedAsset } from '../../server/services/media'
import { getStorage } from '../../server/services/storage'
import { createModelArkMediaFixture } from '../fixtures/modelark-media'
import { createCheckout, confirmCheckout, getWallet } from '../../server/services/billing'
import { VOPLICA_IMAGE_WORKFLOW } from '../../app/entities/studio/voplicaCatalog'

const databaseUrl = process.env.VELA_TEST_DATABASE_URL
test('async Voplica images preserve owner isolation, per-take holds, durable task IDs, ingestion and ambiguous outcomes', {
  skip: !databaseUrl && 'Set VELA_TEST_DATABASE_URL to a loopback PostgreSQL database',
}, async t => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_voplica_images_${randomUUID().replaceAll('-', '')}`
  const admin = postgres(url.toString(), { max: 1, onnotice: () => {} })
  const directory = await mkdtemp(join(tmpdir(), 'vela-voplica-images-')), env = { ...process.env }
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    url.searchParams.set('search_path', schema)
    Object.assign(process.env, { DATABASE_URL: url.toString(), VELA_STORAGE_DRIVER: 'local', VELA_STORAGE_DIR: directory,
      VOPLICA_API_KEY: 'synthetic-never-sent', VELA_GENERATION_ENABLED: 'true', VELA_VOPLICA_ENABLED: 'true',
      VELA_DEMO_PAYMENTS_ENABLED: 'true', VELA_ALLOW_DEMO_PROVIDER_SPEND: 'true' })
    delete process.env.ARK_API_KEY
    await migrate(process.env.DATABASE_URL)
    const db = getDb(), owner = 'voplica-images-alice', other = 'voplica-images-bob'
    await db`INSERT INTO app_users(id) VALUES (${owner}), (${other})`
    await confirmCheckout(owner, (await createCheckout(owner, { packId: 'starter', idempotencyKey: randomUUID() })).id)
    const bytes = await sharp({ create: { width: 400, height: 400, channels: 3, background: '#98b593' } }).png().toBuffer()
    const fixture = await createModelArkMediaFixture(t, { '/image.png': bytes })
    const project = (count = 1) => createProject(owner, parseProjectCreate({ title: 'Synthetic async image',
      nodes: [{ id: 'gen', type: 'generator', x: 0, y: 0, draft: { mode: 'image', modelId: 'voplica-krea-2', trial: false,
        prompt: 'A quiet forest', count, aspect: '1:1', imageQuality: '1k', videoQuality: '720p', durationS: 5, referenceId: null } }],
      edges: [], viewport: { x: 0, y: 0, scale: 1 }, clientMutationId: randomUUID() }))
    const request = (p: Awaited<ReturnType<typeof project>>) => ({ generatorId: 'gen', expectedRevision: p.revision, clientMutationId: randomUUID() })
    const tariff = (draft: { count: number }) => ({ version: 'synthetic', perTakeTokens: 100, totalTokens: 100 * draft.count,
      providerCostUsd: 0.05 * draft.count, retailUsd: 0.1 * draft.count, referenceSurchargeTokens: 0, estimated: true })
    const p = await project(2)
    await assert.rejects(createGeneration(other, p.id, request(p), tariff), { statusCode: 404 })
    await assert.rejects(createGeneration(owner, p.id, request(p)), { statusCode: 503, data: { code: 'pricing_unavailable' } })
    assert.equal((await getWallet(owner)).reservedTokens, 0, 'Unknown pricing cannot create a free or guessed-price job')
    const accepted = await createGeneration(owner, p.id, request(p), tariff)
    const [saved] = await db`SELECT manifest FROM generations WHERE id = ${accepted.generation.id}`
    assert.equal(saved!.manifest.provider, 'voplica')
    assert.equal(saved!.manifest.providerWorkflow, VOPLICA_IMAGE_WORKFLOW)
    assert.equal((await getWallet(owner)).reservedTokens, 200)
    let starts = 0, polls = 0
    const provider: GenerationProvider = {
      async image() { throw new Error('Async images must not use the synchronous method') },
      async video() { throw new Error('Images must not use video submission') },
      async startImage(manifest, _references, takeId) { starts++; assert.equal(manifest.draft.mode, 'image'); return `run-${takeId}` },
      async poll(taskId, manifest) {
        polls++; assert.equal(manifest!.draft.mode, 'image'); assert.ok(taskId.startsWith('run-'))
        return { status: 'succeeded', output: { mode: 'image', provider: 'voplica', fileId: 'result', url: fixture.url('/image.png') } }
      },
    }
    await runGenerationWorkerOnce(provider); await runGenerationWorkerOnce(provider)
    assert.equal(starts, 2); assert.equal(polls, 0)
    const running = await db`SELECT status, provider_task_id, token_state FROM generation_takes WHERE generation_id = ${accepted.generation.id}`
    assert.ok(running.every(take => take.status === 'running' && take.provider_task_id && take.token_state === 'reserved'))
    process.env.VELA_GENERATION_ENABLED = process.env.VELA_VOPLICA_ENABLED = 'false'
    await db`UPDATE generation_takes SET next_attempt_at = now()`
    await runGenerationWorkerOnce(provider); await runGenerationWorkerOnce(provider)
    assert.equal(starts, 2); assert.equal(polls, 2)
    const complete = await generationDto(db, owner, accepted.generation.id)
    assert.ok(complete.takes.every(take => take.status === 'done' && take.assetId))
    const asset = await ownedAsset(db, owner, complete.takes[0]!.assetId!)
    assert.equal(asset.kind, 'generated_image')
    assert.deepEqual(await getStorage().get(asset.source_key), bytes)
    await assert.rejects(ownedAsset(db, other, asset.id), { statusCode: 404 })
    assert.equal((await getWallet(owner)).reservedTokens, 0)
    const spent = await db`SELECT token_state FROM generation_takes WHERE generation_id = ${accepted.generation.id}`
    assert.ok(spent.every(take => take.token_state === 'spent'))
    process.env.VELA_GENERATION_ENABLED = process.env.VELA_VOPLICA_ENABLED = 'true'
    const uncertainProject = await project()
    const uncertain = await createGeneration(owner, uncertainProject.id, request(uncertainProject), tariff)
    const lost = { ...provider, async startImage() { starts++; throw new ProviderFailure('unknown', 'provider_connection_lost') } }
    await runGenerationWorkerOnce(lost)
    assert.equal((await generationDto(db, owner, uncertain.generation.id)).takes[0]!.status, 'unknown')
    assert.equal(await runGenerationWorkerOnce(lost), false)
    assert.equal(starts, 3)
    assert.equal((await getWallet(owner)).reservedTokens, 100, 'An unknown paid result keeps its hold until reconciled')
  } finally {
    await closeDb(); await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`; await admin.end()
    await rm(directory, { recursive: true, force: true })
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key]
    Object.assign(process.env, env)
  }
})
