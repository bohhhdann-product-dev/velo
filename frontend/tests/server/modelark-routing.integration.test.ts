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
import { parseProjectCreate } from '../../server/utils/project-validation'
import { createProject, deleteProject } from '../../server/services/projects'
import { createGeneration, generationDto } from '../../server/services/generations'
import { createCheckout, confirmCheckout, getWallet } from '../../server/services/billing'
import { ownedAsset, uploadImage } from '../../server/services/media'
import { getStorage } from '../../server/services/storage'
import { modelArkProvider } from '../../server/services/generation/modelark'
import { runGenerationWorkerOnce } from '../../server/services/generation/worker'
import { createModelArkMediaFixture, createSyntheticMp4 } from '../fixtures/modelark-media'

const models = [
  ['seedance-2-5', 'dreamina-seedance-2-5-260628', 'ARK_SEEDANCE_2_5_MODEL'],
  ['seedance-2-5-flash', 'dreamina-seedance-2-5-flash-261115', 'ARK_SEEDANCE_2_5_FLASH_MODEL'],
  ['seedance-2-0', 'dreamina-seedance-2-0-260128', 'ARK_SEEDANCE_2_0_MODEL'],
  ['seedance-2-0-fast', 'dreamina-seedance-2-0-fast-260128', 'ARK_SEEDANCE_2_0_FAST_MODEL'],
  ['seedance-2-0-mini', 'dreamina-seedance-2-0-mini-260615', 'ARK_SEEDANCE_2_0_MINI_MODEL'],
] as const
const databaseUrl = process.env.VELA_TEST_DATABASE_URL

test('ModelArk model routing: admission limits, isolated model configuration, immutable requests and token settlement', {
  skip: !databaseUrl && 'Set VELA_TEST_DATABASE_URL to a loopback PostgreSQL database',
}, async t => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_modelark_routing_${randomUUID().replaceAll('-', '')}`
  const admin = postgres(url.toString(), { max: 1, onnotice: () => {} })
  const directory = await mkdtemp(join(tmpdir(), 'vela-modelark-routing-'))
  const env = { ...process.env }
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    url.searchParams.set('search_path', schema)
    process.env.DATABASE_URL = url.toString()
    process.env.NODE_ENV = 'test'
    process.env.VELA_STORAGE_DRIVER = 'local'
    process.env.VELA_STORAGE_DIR = directory
    process.env.ARK_API_KEY = 'synthetic-modelark-routing-key-never-sent'
    process.env.VELA_GENERATION_ENABLED = 'true'
    process.env.VELA_DEMO_PAYMENTS_ENABLED = 'true'
    process.env.VELA_ALLOW_DEMO_PROVIDER_SPEND = 'true'
    delete process.env.ARK_BASE_URL
    delete process.env.ARK_IMAGE_MODEL
    delete process.env.ARK_VIDEO_MODEL
    for (const [, , variable] of models) delete process.env[variable]
    await migrate(process.env.DATABASE_URL)
    const db = getDb()
    const owner = 'modelark-routing-owner'
    await db`INSERT INTO app_users(id) VALUES (${owner}), ('modelark-routing-other')`
    const checkout = await createCheckout(owner, { packId: 'starter', idempotencyKey: randomUUID() })
    await confirmCheckout(owner, checkout.id)
    const image = await sharp({ create: { width: 400, height: 400, channels: 3, background: '#608060' } }).png().toBuffer()
    const source = await uploadImage(owner, image, 'image/png', 'landscape-reference.png')
    const sources = [source]
    // Limits apply to distinct owned assets after reference deduplication.
    // Repeating one asset eleven times is now a valid single-reference input.
    for (let index = 1; index < 11; index++)
      sources.push(await uploadImage(owner, image, 'image/png', `landscape-reference-${index}.png`))
    const fixture = await createModelArkMediaFixture(t, { '/video.mp4': createSyntheticMp4(), '/poster.png': image })

    async function projectFor(modelId: string, durationS = 5, referenceCount = 0) {
      const references = Array.from({ length: referenceCount }, (_, index) => ({
        id: `reference_${index}`, type: 'reference', x: 0, y: index * 420, name: `Landscape ${index + 1}`,
        handle: `landscape_${index + 1}`, assetId: sources[index]!.id, assetKind: 'image',
      }))
      return createProject(owner, parseProjectCreate({ title: 'Synthetic ModelArk routing',
        nodes: [...references, { id: 'generator', type: 'generator', x: 500, y: 0,
          draft: { modelId, mode: 'video', trial: false, prompt: 'A slow camera movement through a quiet forest',
            aspect: '16:9', imageQuality: '1k', videoQuality: '480p', durationS, count: 1, referenceId: null } }],
        edges: references.map(reference => ({ id: `input_${reference.id}`, from: reference.id, to: 'generator' })),
        viewport: { x: 0, y: 0, scale: 1 }, clientMutationId: randomUUID() }))
    }
    async function queue(project: Awaited<ReturnType<typeof projectFor>>) {
      return createGeneration(owner, project.id, { generatorId: 'generator', expectedRevision: project.revision,
        clientMutationId: randomUUID() })
    }
    async function cancel(accepted: Awaited<ReturnType<typeof queue>>) {
      await deleteProject(owner, accepted.project.id, { expectedRevision: accepted.project.revision!, clientMutationId: randomUUID() })
      assert.equal((await getWallet(owner)).reservedTokens, 0)
    }
    async function rejectedWithoutCharge(project: Awaited<ReturnType<typeof projectFor>>, statusCode: number, code: string) {
      const wallet = await getWallet(owner)
      const [before] = await db`SELECT count(*)::int AS count FROM generation_takes`
      await assert.rejects(queue(project), { statusCode, data: { code } })
      const [after] = await db`SELECT count(*)::int AS count FROM generation_takes`
      const [generation] = await db`SELECT count(*)::int AS count FROM generations WHERE project_id = ${project.id}`
      assert.equal(after!.count, before!.count, 'Rejected admission must not create any takes')
      assert.equal(generation!.count, 0, 'Rejected admission must not create a generation')
      assert.deepEqual(await getWallet(owner), wallet, 'Rejected admission must not reserve or spend tokens')
    }

    for (const [modelId, providerModel] of models) {
      const accepted = await queue(await projectFor(modelId))
      const [row] = await db`SELECT manifest FROM generations WHERE id = ${accepted.generation.id}`
      assert.equal(row!.manifest.provider, 'modelark')
      assert.equal(row!.manifest.providerModel, providerModel, `${modelId} must freeze its own provider model`)
      assert.equal(row!.manifest.draft.modelId, modelId)
      assert.equal(accepted.generation.takes[0]!.status, 'queued')
      assert.equal((await getWallet(owner)).reservedTokens, accepted.generation.priceTokens)
      await cancel(accepted)
    }

    for (const [modelId] of models.filter(([id]) => id.startsWith('seedance-2-0'))) {
      await rejectedWithoutCharge(await projectFor(modelId, 16), 400, 'invalid_duration')
      await rejectedWithoutCharge(await projectFor(modelId, 5, 10), 400, 'too_many_references')
    }
    await rejectedWithoutCharge(await projectFor('seedance-2-5-flash', 5, 11), 400, 'too_many_references')

    for (const [modelId, , variable] of models) {
      process.env[variable] = ''
      await rejectedWithoutCharge(await projectFor(modelId), 503, 'model_disabled')
      delete process.env[variable]
    }
    process.env.ARK_SEEDANCE_2_0_MODEL = 'unverified-model'
    await rejectedWithoutCharge(await projectFor('seedance-2-0'), 503, 'model_disabled')
    const unaffected = await queue(await projectFor('seedance-2-5'))
    const [unaffectedRow] = await db`SELECT manifest FROM generations WHERE id = ${unaffected.generation.id}`
    assert.equal(unaffectedRow!.manifest.providerModel, 'dreamina-seedance-2-5-260628')
    await cancel(unaffected)
    delete process.env.ARK_SEEDANCE_2_0_MODEL

    // Exercise the actual adapter, worker, private media ingestion and token capture.
    // Changing endpoint configuration after admission must not reroute an accepted job.
    const startingWallet = await getWallet(owner)
    const accepted = await queue(await projectFor('seedance-2-0', 5, 1))
    process.env.ARK_SEEDANCE_2_0_MODEL = 'ep-synthetic-new-configuration'
    const calls: Array<{ path: string; method: string }> = []
    const provider = modelArkProvider((async (input, init) => {
      const requestUrl = new URL(String(input))
      assert.equal(requestUrl.origin, 'https://ark.ap-southeast.bytepluses.com')
      calls.push({ path: requestUrl.pathname, method: init?.method ?? 'GET' })
      if (init?.method === 'POST') {
        assert.equal(requestUrl.pathname, '/api/v3/contents/generations/tasks')
        const body = JSON.parse(String(init.body))
        assert.equal(body.model, 'dreamina-seedance-2-0-260128', 'Submission uses the frozen model, not a changed endpoint')
        assert.equal(body.duration, 5)
        assert.equal(body.output_format, undefined)
        assert.equal(body.omni_reference_task_type, undefined)
        assert.equal(body.content[1].role, 'reference_image')
        assert.match(body.content[1].image_url.url, /^data:image\/webp;base64,/)
        return Response.json({ id: 'synthetic-modelark-routing-task' })
      }
      assert.equal(requestUrl.pathname, '/api/v3/contents/generations/tasks/synthetic-modelark-routing-task')
      return Response.json({ status: 'succeeded', content: { video_url: fixture.url('/video.mp4'), last_frame_url: fixture.url('/poster.png') } })
    }) as typeof fetch)
    assert.equal(await runGenerationWorkerOnce(provider), true)
    const pending = await generationDto(db, owner, accepted.generation.id)
    assert.equal(pending.takes[0]!.status, 'running')
    assert.equal(calls.length, 1)
    const runningWallet = await getWallet(owner)
    assert.equal(runningWallet.totalTokens, startingWallet.totalTokens)
    assert.equal(runningWallet.reservedTokens, accepted.generation.priceTokens)
    await db`UPDATE generation_takes SET next_attempt_at = now() WHERE id = ${pending.takes[0]!.id}`
    assert.equal(await runGenerationWorkerOnce(provider), true)
    const completed = await generationDto(db, owner, accepted.generation.id)
    assert.equal(completed.takes[0]!.status, 'done')
    assert.deepEqual(calls.map(call => call.method), ['POST', 'GET'], 'A complete video uses exactly one paid submission')
    const output = await ownedAsset(db, owner, completed.takes[0]!.assetId!)
    assert.equal(output.mime_type, 'video/mp4')
    assert.deepEqual(await getStorage().get(output.source_key), createSyntheticMp4())
    assert.match(completed.takes[0]!.url!, /^\/api\/assets\/.*\/file\?variant=source$/)
    assert.ok(completed.takes[0]!.posterUrl)
    await assert.rejects(ownedAsset(db, 'modelark-routing-other', output.id), { statusCode: 404 })
    const finalWallet = await getWallet(owner)
    assert.equal(finalWallet.reservedTokens, 0)
    assert.equal(finalWallet.totalTokens, startingWallet.totalTokens - accepted.generation.priceTokens!)
    const [frozen] = await db`SELECT manifest FROM generations WHERE id = ${accepted.generation.id}`
    assert.equal(frozen!.manifest.providerModel, 'dreamina-seedance-2-0-260128')
    assert.equal(await runGenerationWorkerOnce(provider), false, 'Completed work must not repeat a provider request')
  } finally {
    await closeDb()
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end()
    await rm(directory, { recursive: true, force: true })
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key]
    Object.assign(process.env, env)
  }
})
