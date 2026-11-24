import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import postgres from 'postgres'
import sharp from 'sharp'
import { createApp, createRouter, toNodeListener } from 'h3'
import cropHandler from '../../server/api/assets/[id]/crop.post'
import { createImageCrop } from '../../server/services/image-crops'
import { uploadImage, ownedAsset, deleteAsset, withImageSlot } from '../../server/services/media'
import { validateProjectReferences } from '../../server/services/project-media'
import { getStorage } from '../../server/services/storage'
import { getDb, closeDb } from '../../server/utils/db'
import { migrate } from '../../scripts/migrate.mjs'

const databaseUrl = process.env.VELA_TEST_DATABASE_URL
test('private immutable image copies against isolated PostgreSQL', {
  skip: !databaseUrl && 'Set VELA_TEST_DATABASE_URL to a local PostgreSQL database',
}, async (t) => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Refusing a remote test database')
  const schema = `vela_crop_test_${randomUUID().replaceAll('-', '')}`
  const admin = postgres(url.toString(), { onnotice: () => {} })
  const directory = await mkdtemp(join(tmpdir(), 'vela-crop-integration-'))
  const originalEnv = { ...process.env }
  const app = createApp().use(createRouter().post('/api/assets/:id/crop', cropHandler))
  const server = createServer(toNodeListener(app))
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    url.searchParams.set('search_path', schema)
    Object.assign(process.env, { DATABASE_URL: url.toString(), VELA_STORAGE_DRIVER: 'local', VELA_STORAGE_DIR: directory,
      VELA_AUTH_MODE: 'local', VELA_LOCAL_AUTH_TOKEN: 'local-crop-test-token-1234567890', VELA_LOCAL_USER_ID: 'alice', NODE_ENV: 'test' })
    delete process.env.VELA_LEGAL_PREVIEW_ENABLED
    await migrate(url.toString())
    const db = getDb()
    await db`INSERT INTO app_users(id) VALUES ('alice'), ('bob')`
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
    process.env.VELA_ALLOWED_ORIGINS = origin
    const headers = { authorization: `Bearer ${process.env.VELA_LOCAL_AUTH_TOKEN}`, 'content-type': 'application/json' }
    const bytes = await sharp({ create: { width: 128, height: 96, channels: 3, background: '#3872a1' } }).png().toBuffer()
    const original = await uploadImage('alice', bytes, 'image/png', 'Finished image')
    await db`UPDATE assets SET kind = 'generated_image' WHERE id = ${original.id}`
    const source = await ownedAsset(db, 'alice', original.id)
    const sourceBytes = await getStorage().get(source.source_key)
    const request = { crop: { x: 64, y: 0, width: 64, height: 96, outputWidth: 32, outputHeight: 48 }, clientMutationId: randomUUID() }
    let copy: Awaited<ReturnType<typeof createImageCrop>>
    const count = async () => Number((await db`SELECT count(*) AS count FROM assets WHERE owner_id = 'alice'`)[0]!.count)
    await t.test('authentication, origin, ownership and body-size boundaries', async () => {
      assert.equal((await fetch(`${origin}/api/assets/${original.id}/crop`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(request) })).status, 401)
      assert.equal((await fetch(`${origin}/api/assets/${original.id}/crop`, { method: 'POST', headers: { ...headers, origin: 'https://untrusted.invalid' }, body: JSON.stringify(request) })).status, 403)
      process.env.VELA_LOCAL_USER_ID = 'bob'
      assert.equal((await fetch(`${origin}/api/assets/${original.id}/crop`, { method: 'POST', headers, body: JSON.stringify(request) })).status, 404)
      process.env.VELA_LOCAL_USER_ID = 'alice'
      assert.equal((await fetch(`${origin}/api/assets/${original.id}/crop`, { method: 'POST', headers, body: JSON.stringify({ ...request, padding: 'x'.repeat(5000) }) })).status, 413)
      assert.equal(await count(), 1)
    })
    await t.test('concurrent retries create one durable copy and preserve the original bytes', async () => {
      const responses = await Promise.all([1, 2].map(() => fetch(`${origin}/api/assets/${original.id}/crop`, { method: 'POST', headers, body: JSON.stringify(request) })))
      assert.ok(responses.every((response) => response.status === 201))
      const [first, replay] = await Promise.all(responses.map((response) => response.json()))
      assert.deepEqual(first, replay)
      copy = first.asset
      assert.notEqual(copy.id, original.id)
      assert.equal(copy.width, 32)
      assert.equal(copy.height, 48)
      assert.match(copy.url, /^\/api\/assets\//)
      assert.equal(await count(), 2)
      assert.deepEqual(await getStorage().get(source.source_key), sourceBytes)
      const stored = await ownedAsset(db, 'alice', copy.id)
      assert.equal(stored.kind, 'upload')
      assert.equal((await sharp(await getStorage().get(stored.source_key)).metadata()).width, 32)
      await assert.rejects(createImageCrop('alice', original.id, { ...request, crop: { ...request.crop, x: 0 } }), { statusCode: 409 })
      await assert.rejects(createImageCrop('bob', original.id, request), { statusCode: 404 })
    })
    await t.test('edited image is an owned durable reference and cannot be removed while pinned', async () => {
      const node = { id: 'edited', type: 'reference', assetKind: 'image', assetId: copy.id, x: 0, y: 0, name: 'Edited copy' }
      await db.begin((tx) => validateProjectReferences(tx, 'alice', [node]))
      await assert.rejects(db.begin((tx) => validateProjectReferences(tx, 'bob', [node])), { statusCode: 404 })
      await db`INSERT INTO projects(id, owner_id, title, board, viewport) VALUES ('edited-project', 'alice', 'Edited',
        ${db.json({ schemaVersion: 1, nodes: [node], edges: [] })}, ${db.json({ x: 0, y: 0, scale: 1 })})`
      await assert.rejects(deleteAsset('alice', copy.id), { statusCode: 409 })
      assert.ok(await ownedAsset(db, 'alice', original.id), 'The original remains independently available')
    })
    await t.test('invalid bounds, video sources and expired receipts create no extra assets', async () => {
      const before = await count()
      await assert.rejects(createImageCrop('alice', original.id, { ...request, clientMutationId: randomUUID(), crop: { ...request.crop, x: 100 } }), { statusCode: 400 })
      const sheetRequest = { ...request, clientMutationId: randomUUID() }
      await db`UPDATE assets SET kind = 'sheet' WHERE id = ${original.id}`
      await assert.rejects(createImageCrop('alice', original.id, sheetRequest), { statusCode: 400, data: { code: 'character_sheet_edit_unsupported' } })
      const [sheetReceipt] = await db`SELECT 1 FROM mutation_receipts WHERE owner_id = 'alice' AND scope = 'assets:crop' AND client_mutation_id = ${sheetRequest.clientMutationId}`
      assert.equal(sheetReceipt, undefined, 'Rejected character-sheet edits cannot create a receipt or ordinary-image copy')
      assert.equal(await count(), before)
      await db`UPDATE assets SET kind = 'generated_image' WHERE id = ${original.id}`
      await db`UPDATE assets SET mime_type = 'video/mp4' WHERE id = ${original.id}`
      await assert.rejects(createImageCrop('alice', original.id, { ...request, clientMutationId: randomUUID() }), { statusCode: 415 })
      await db`UPDATE assets SET mime_type = 'image/webp' WHERE id = ${original.id}`
      await db`UPDATE mutation_receipts SET created_at = now() - interval '8 days' WHERE owner_id = 'alice' AND scope = 'assets:crop' AND client_mutation_id = ${request.clientMutationId}`
      await assert.rejects(createImageCrop('alice', original.id, request), { statusCode: 410 })
      assert.equal(await count(), before)
    })
    await t.test('failed writes roll back rows and files, then the same edit can be retried', async () => {
      const storage = getStorage(), put = storage.put, written: string[] = []
      const retry = { ...request, clientMutationId: randomUUID() }, before = await count()
      storage.put = async (key, value, mime) => {
        written.push(key)
        if (key.endsWith('/preview.webp')) throw new Error('Synthetic crop storage failure')
        return put(key, value, mime)
      }
      try { await assert.rejects(createImageCrop('alice', original.id, retry), /Synthetic crop storage failure/) }
      finally { storage.put = put }
      assert.equal(await count(), before)
      for (const key of written) await assert.rejects(storage.get(key), { code: 'ENOENT' })
      const saved = await createImageCrop('alice', original.id, retry)
      assert.deepEqual(await createImageCrop('alice', original.id, retry), saved)
    })
    await t.test('shared decode slots and media quota bound crop work', async () => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => { release = resolve })
      const held = [withImageSlot(() => gate), withImageSlot(() => gate)]
      try { await assert.rejects(createImageCrop('alice', original.id, { ...request, clientMutationId: randomUUID() }), { statusCode: 429 }) }
      finally { release(); await Promise.all(held) }
      const before = await count()
      process.env.VELA_MAX_ASSETS = String(before)
      await assert.rejects(createImageCrop('alice', original.id, { ...request, clientMutationId: randomUUID() }), { statusCode: 413 })
      assert.equal(await count(), before)
      delete process.env.VELA_MAX_ASSETS
    })
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await closeDb()
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end()
    await rm(directory, { recursive: true, force: true })
    for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key]
    Object.assign(process.env, originalEnv)
  }
})
