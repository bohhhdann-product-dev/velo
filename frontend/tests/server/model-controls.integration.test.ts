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
import { uploadImage } from '../../server/services/media'
import { createProject } from '../../server/services/projects'
import { createGeneration, quoteSavedGeneration } from '../../server/services/generations'
import { parseProjectCreate } from '../../server/utils/project-validation'
import { defaultDraft } from '../../app/entities/studio/catalog'
import { quoteGeneration } from '../../app/entities/studio/pricing'

const databaseUrl = process.env.VELA_TEST_DATABASE_URL
test('model controls persist into admitted manifests with ownership checks and resolved reference limits', {
  skip: !databaseUrl && 'Set VELA_TEST_DATABASE_URL to a loopback PostgreSQL database',
}, async () => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_model_controls_${randomUUID().replaceAll('-', '')}`
  const admin = postgres(url.toString(), { max: 1, onnotice: () => {} })
  const directory = await mkdtemp(join(tmpdir(), 'vela-model-controls-'))
  const previous = { ...process.env }
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    url.searchParams.set('search_path', schema)
    Object.assign(process.env, { DATABASE_URL: url.toString(), VELA_STORAGE_DRIVER: 'local', VELA_STORAGE_DIR: directory,
      ARK_API_KEY: 'synthetic-key-never-sent', VELA_GENERATION_ENABLED: 'true' })
    delete process.env.ARK_BASE_URL
    await migrate(process.env.DATABASE_URL)
    const db = getDb()
    await db`INSERT INTO app_users(id) VALUES ('controls-owner'), ('controls-other')`
    const assets = []
    for (const color of ['#cc2222', '#22cc22', '#2222cc', '#aa00bb', '#11ccaa', '#667700', '#ffaabb', '#002244', '#bb7733', '#224466']) {
      const bytes = await sharp({ create: { width: 400, height: 400, channels: 3, background: color } }).png().toBuffer()
      assets.push(await uploadImage('controls-owner', bytes, 'image/png', 'synthetic.png'))
    }
    const refs = ['start', 'scene', 'end', 'alias'].map((id, index) => ({ id, type: 'reference', x: 0, y: index * 100,
      assetId: assets[index === 3 ? 1 : index]!.id, name: id, handle: id, assetKind: 'image' }))
    async function project(edges: Array<{ from: string; slot?: 'start' | 'end' }>, sound?: boolean, modelId = 'seedance-2-5') {
      return createProject('controls-owner', parseProjectCreate({ title: 'Synthetic model controls', clientMutationId: randomUUID(),
        nodes: [{ id: 'generator', type: 'generator', x: 500, y: 0,
          draft: { ...defaultDraft(), mode: 'video', modelId, durationS: 5, count: 1, prompt: 'A landscape',
            ...(sound !== undefined ? { sound } : {}) } }, ...refs],
        edges: edges.map((edge, index) => ({ ...edge, id: `edge${index}`, to: 'generator' })),
        viewport: { x: 0, y: 0, scale: 1 } }))
    }
    // Admission only: no worker or provider is invoked. The synthetic quote is
    // zero so the test does not need checkout or a real token balance.
    async function admitted(value: Awaited<ReturnType<typeof project>>) {
      const accepted = await createGeneration('controls-owner', value.id,
        { generatorId: 'generator', expectedRevision: value.revision, clientMutationId: randomUUID() },
        (draft, count) => quoteGeneration(draft, count, 100))
      const [row] = await db`SELECT manifest, draft FROM generations WHERE id = ${accepted.generation.id}`
      return row!
    }
    const mixed = await project([{ from: 'end', slot: 'end' }, { from: 'scene' }, { from: 'alias' }, { from: 'start', slot: 'start' }], false)
    const stored = await admitted(mixed)
    assert.equal(stored.draft.sound, false)
    assert.deepEqual(stored.manifest.references.map((ref: { assetId: string; role: string }) => [ref.assetId, ref.role]),
      assets.slice(0, 3).map(asset => [asset.id, 'reference_image']))
    assert.equal(stored.manifest.prompt, 'Image 1 is the first frame.\nImage 3 is the last frame.\nA landscape')
    const exact = await admitted(await project([{ from: 'end', slot: 'end' }, { from: 'start', slot: 'start' }]))
    assert.equal(exact.draft.sound, true, 'Older missing sound values freeze the existing on behavior')
    assert.deepEqual(exact.manifest.references.map((ref: { role: string }) => ref.role), ['first_frame', 'last_frame'])
    const endOnly = await admitted(await project([{ from: 'end', slot: 'end' }]))
    assert.equal(endOnly.manifest.references[0].role, 'reference_image')
    assert.equal(endOnly.manifest.prompt, 'Image 1 is the last frame.\nA landscape')
    const unsupported = await project([], false, 'minimax-h3')
    await assert.rejects(quoteSavedGeneration('controls-owner', unsupported.id,
      { generatorId: 'generator', expectedRevision: unsupported.revision }), { statusCode: 400, data: { code: 'unsupported_sound' } })
    await assert.rejects(quoteSavedGeneration('controls-other', mixed.id,
      { generatorId: 'generator', expectedRevision: mixed.revision }), { statusCode: 404 })
    const tooMany = await createProject('controls-owner', parseProjectCreate({ title: 'Excess distinct inputs', clientMutationId: randomUUID(),
      nodes: [{ id: 'generator', type: 'generator', x: 0, y: 0, draft: { ...defaultDraft(), mode: 'video', modelId: 'seedance-2-0' } },
        ...assets.map((asset, index) => ({ id: `ref${index}`, type: 'reference', x: 0, y: 0, assetId: asset.id, name: `Input ${index}` }))],
      edges: assets.map((_, index) => ({ id: `edge${index}`, from: `ref${index}`, to: 'generator', ...(index === 0 ? { slot: 'start' } : {}) })),
      viewport: { x: 0, y: 0, scale: 1 } }))
    await assert.rejects(quoteSavedGeneration('controls-owner', tooMany.id,
      { generatorId: 'generator', expectedRevision: tooMany.revision }), { statusCode: 400, data: { code: 'too_many_references' } })

    // One result card shows take 10 while its hidden takes supply every input.
    // The real manifest resolver must retain each edge's selected asset before
    // ordering, deduplicating aliases, calculating limits and naming image N.
    const sourceGeneration = randomUUID()
    await db`INSERT INTO generations(id, owner_id, project_id, generator_id, draft, manifest)
      VALUES (${sourceGeneration}, 'controls-owner', ${mixed.id}, 'synthetic-source',
        ${db.json({ ...defaultDraft() })}, ${db.json({ references: [] })})`
    const sourceTakes = assets.map(() => randomUUID())
    for (let index = 0; index < sourceTakes.length; index++)
      await db`INSERT INTO generation_takes(id, generation_id, status, output_asset_id)
        VALUES (${sourceTakes[index]!}, ${sourceGeneration}, 'done', ${assets[index]!.id})`
    const grouped = async (overflow = false) => createProject('controls-owner', parseProjectCreate({
      title: 'Hidden pinned inputs', clientMutationId: randomUUID(),
      nodes: [{ id: 'generator', type: 'generator', x: 500, y: 0, draft: { ...defaultDraft(), mode: 'video',
        modelId: 'seedance-2-0', count: 1, prompt: 'Show @scene' } },
      { id: 'group', type: 'take', x: 0, y: 0, takeId: sourceTakes[9], generationId: sourceGeneration,
        takes: sourceTakes.map(takeId => ({ takeId, generationId: sourceGeneration })) }, refs[1]!],
      edges: [{ id: 'end', from: 'group', to: 'generator', slot: 'end', takeId: sourceTakes[2] },
        ...[1, 3, 4, 5, 6, 7, 8, ...(overflow ? [9] : [])].map(index =>
          ({ id: `input${index}`, from: 'group', to: 'generator', takeId: sourceTakes[index] })),
        { id: 'alias', from: 'scene', to: 'generator' },
        { id: 'start', from: 'group', to: 'generator', slot: 'start', takeId: sourceTakes[0] }],
      viewport: { x: 0, y: 0, scale: 1 },
    }))
    const pinned = await admitted(await grouped())
    assert.deepEqual(pinned.manifest.references.map((ref: { assetId: string }) => ref.assetId),
      [0, 1, 3, 4, 5, 6, 7, 8, 2].map(index => assets[index]!.id))
    assert.ok(pinned.manifest.prompt.startsWith('Image 1 is the first frame.\nImage 9 is the last frame.\n'))
    assert.ok(pinned.manifest.prompt.endsWith('\nShow image 2'))
    const stillGuidance = pinned.manifest.prompt.split('\n').filter((line: string) => line.includes('are earlier generated images.'))
    assert.equal(stillGuidance.length, 1, 'All generated stills share compact continuity guidance')
    assert.deepEqual([...stillGuidance[0]!.matchAll(/image (\d+)/g)]
      .map(match => Number(match[1])).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9],
    'Every distinct generated still keeps its correctly numbered continuity guidance')
    const overPinnedLimit = await grouped(true)
    await assert.rejects(quoteSavedGeneration('controls-owner', overPinnedLimit.id,
      { generatorId: 'generator', expectedRevision: overPinnedLimit.revision }), { statusCode: 400, data: { code: 'too_many_references' } })
  } finally {
    await closeDb()
    await rm(directory, { recursive: true, force: true })
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key]
    Object.assign(process.env, previous)
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end({ timeout: 2 })
  }
})
