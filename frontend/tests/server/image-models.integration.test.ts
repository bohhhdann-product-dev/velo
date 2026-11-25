import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import postgres from 'postgres'
import sharp from 'sharp'
import { migrate } from '../../scripts/migrate.mjs'
import { closeDb, getDb } from '../../server/utils/db'
import { parseProjectCreate } from '../../server/utils/project-validation'
import { createProject } from '../../server/services/projects'
import { createGeneration, generationDto, quoteSavedGeneration } from '../../server/services/generations'
import { createCheckout, confirmCheckout, getWallet } from '../../server/services/billing'
import { ownedAsset, uploadImage } from '../../server/services/media'
import { getStorage } from '../../server/services/storage'
import { modelArkProvider } from '../../server/services/generation/modelark'
import { MODELARK_IMAGE_MODELS } from '../../server/services/generation/modelark-models'
import { runGenerationWorkerOnce } from '../../server/services/generation/worker'
import { defaultDraft, imageModel } from '../../app/entities/studio/catalog'
import { quoteGeneration } from '../../app/entities/studio/pricing'
import { createModelArkMediaFixture } from '../fixtures/modelark-media'

const databaseUrl = process.env.VELA_TEST_DATABASE_URL
test('image models admit supported inputs, freeze routing and prices, ingest private output and settle exact tokens', {
  skip: !databaseUrl && 'Set VELA_TEST_DATABASE_URL to a loopback PostgreSQL database',
}, async t => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_image_models_${randomUUID().replaceAll('-', '')}`
  const admin = postgres(url.toString(), { max: 1, onnotice: () => {} })
  const directory = await mkdtemp(join(tmpdir(), 'vela-image-models-'))
  const previous = { ...process.env }
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    url.searchParams.set('search_path', schema)
    for (const key of Object.keys(process.env)) if (key.startsWith('ARK_')) delete process.env[key]
    Object.assign(process.env, { DATABASE_URL: url.toString(), NODE_ENV: 'test', VELA_STORAGE_DRIVER: 'local',
      VELA_STORAGE_DIR: directory, ARK_API_KEY: 'synthetic-image-model-key-never-sent', VELA_GENERATION_ENABLED: 'true',
      VELA_DEMO_PAYMENTS_ENABLED: 'true', VELA_ALLOW_DEMO_PROVIDER_SPEND: 'true' })
    await migrate(process.env.DATABASE_URL)
    const db = getDb(), owner = 'image-model-owner'
    await db`INSERT INTO app_users(id) VALUES (${owner}), ('image-model-other')`
    const checkout = await createCheckout(owner, { packId: 'starter', idempotencyKey: randomUUID() })
    await confirmCheckout(owner, checkout.id)
    const bytes = await sharp({ create: { width: 400, height: 400, channels: 3, background: '#779944' } }).png().toBuffer()
    const assets = []
    for (let index = 0; index < 11; index++) assets.push(await uploadImage(owner, bytes, 'image/png', `reference-${index}.png`))
    const fixture = await createModelArkMediaFixture(t, { '/result.png': bytes })
    function board(modelId: string, count: number, imageQuality = '1k') {
      const refs = assets.slice(0, count).map((asset, index) => ({ id: `ref_${index}`, type: 'reference',
        x: 0, y: index * 100, name: `Reference ${index}`, handle: `ref_${index}`, assetId: asset.id, assetKind: 'image' }))
      return parseProjectCreate({ title: 'Synthetic image model routing', clientMutationId: randomUUID(),
        nodes: [...refs, { id: 'generator', type: 'generator', x: 500, y: 0,
          draft: { ...defaultDraft(), modelId, count: 1, imageQuality, aspect: '16:9', prompt: 'A forest' } }],
        edges: refs.map(ref => ({ id: `edge_${ref.id}`, from: ref.id, to: 'generator' })), viewport: { x: 0, y: 0, scale: 1 } })
    }
    for (const model of MODELARK_IMAGE_MODELS) {
      const limit = imageModel({ modelId: model.id }).maxReferences
      assert.throws(() => board(model.id, limit + 1), { statusCode: 400 })
      const project = await createProject(owner, board(model.id, limit))
      const before = await getWallet(owner)
      const quote = await quoteSavedGeneration(owner, project.id, { generatorId: 'generator', expectedRevision: project.revision })
      assert.equal(quote.quote.totalTokens, quoteGeneration({ ...defaultDraft(), modelId: model.id, count: 1 }, limit)!.totalTokens)
      const accepted = await createGeneration(owner, project.id, { generatorId: 'generator', expectedRevision: project.revision,
        clientMutationId: randomUUID(), expectedPriceTokens: quote.quote.totalTokens, pricingVersion: quote.quote.version })
      assert.equal((await getWallet(owner)).reservedTokens, quote.quote.totalTokens)
      process.env[model.env] = 'ep-changed-after-admission'
      let paidCalls = 0
      const provider = modelArkProvider((async (input, init) => {
        paidCalls++
        assert.equal(String(input), 'https://ark.ap-southeast.bytepluses.com/api/v3/images/generations')
        assert.equal(init?.method, 'POST')
        const body = JSON.parse(String(init?.body))
        assert.equal(body.model, model.providerModel, 'The admitted model is immutable')
        assert.equal(body.size, '1424x800')
        assert.equal(body.image.length, limit)
        assert.ok(body.image.every((image: string) => image.startsWith('data:image/webp;base64,')))
        assert.equal(body.output_format, 'png')
        assert.equal(body.n, undefined)
        return Response.json({ data: [{ url: fixture.url('/result.png') }] })
      }) as typeof fetch)
      assert.equal(await runGenerationWorkerOnce(provider), true)
      assert.equal(paidCalls, 1)
      const complete = await generationDto(db, owner, accepted.generation.id)
      assert.equal(complete.takes[0]!.status, 'done')
      const output = await ownedAsset(db, owner, complete.takes[0]!.assetId!)
      assert.deepEqual(await getStorage().get(output.source_key), bytes)
      await assert.rejects(ownedAsset(db, 'image-model-other', output.id), { statusCode: 404 })
      const after = await getWallet(owner)
      assert.equal(after.reservedTokens, 0)
      assert.equal(after.totalTokens, before.totalTokens - quote.quote.totalTokens)
      const [frozen] = await db`SELECT manifest, token_quote FROM generations WHERE id = ${complete.id}`
      assert.equal(frozen!.manifest.providerModel, model.providerModel)
      assert.equal(frozen!.token_quote.version, quote.quote.version)
      assert.equal(await runGenerationWorkerOnce(provider), false)
      process.env[model.env] = ''
      const disabled = await createProject(owner, board(model.id, 0))
      await assert.rejects(createGeneration(owner, disabled.id, { generatorId: 'generator', expectedRevision: disabled.revision,
        clientMutationId: randomUUID() }), { statusCode: 503, data: { code: 'model_disabled' } })
      assert.deepEqual(await getWallet(owner), after, 'Disabled model never reserves or spends')
      delete process.env[model.env]
    }
    const unsupported = await createProject(owner, board('unverified-image-model', 0))
    await assert.rejects(createGeneration(owner, unsupported.id, { generatorId: 'generator', expectedRevision: unsupported.revision,
      clientMutationId: randomUUID() }), { statusCode: 400, data: { code: 'unsupported_model' } })
  } finally {
    await closeDb()
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end()
    await rm(directory, { recursive: true, force: true })
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key]
    Object.assign(process.env, previous)
  }
})
