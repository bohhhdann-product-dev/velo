import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import postgres from 'postgres'
import { migrate } from '../../scripts/migrate.mjs'
import { closeDb, getDb } from '../../server/utils/db'
import { listCharacterOutputs } from '../../server/services/character-outputs'

const databaseUrl = process.env.VELA_TEST_DATABASE_URL
test('character outputs use immutable pins, owner scope, finished status, newest-first cap and live projects', {
  skip: !databaseUrl && 'Set VELA_TEST_DATABASE_URL to a loopback PostgreSQL database',
}, async () => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_character_outputs_${randomUUID().replaceAll('-', '')}`
  const admin = postgres(url.toString(), { max: 1, onnotice: () => {} })
  const previous = process.env.DATABASE_URL
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    url.searchParams.set('search_path', schema)
    process.env.DATABASE_URL = url.toString()
    await migrate(process.env.DATABASE_URL)
    const db = getDb()
    await db`INSERT INTO app_users(id) VALUES ('alice'), ('bob')`
    await db`INSERT INTO characters(id, owner_id, document) VALUES ('hero', 'alice', '{}'::jsonb), ('other', 'alice', '{}'::jsonb), ('foreign', 'bob', '{}'::jsonb)`
    await db`INSERT INTO projects(id, owner_id, title, board, viewport) VALUES ('p', 'alice', 'Scene', '{}'::jsonb, '{}'::jsonb), ('deleted', 'alice', 'Deleted', '{}'::jsonb, '{}'::jsonb), ('foreign', 'bob', 'Foreign', '{}'::jsonb, '{}'::jsonb)`
    await db`UPDATE projects SET deleted_at = now() WHERE id = 'deleted'`
    async function asset(owner = 'alice', video = false) {
      const id = randomUUID()
      await db`INSERT INTO assets(id, owner_id, name, kind, mime_type, size_bytes, width, height, source_key, preview_key, sha256)
        VALUES (${id}, ${owner}, 'Fixture', ${video ? 'generated_video' : 'sheet'}, ${video ? 'video/mp4' : 'image/png'}, 10, 100, 100, ${`source/${id}`}, ${`preview/${id}`}, 'fixture')`
      if (!video) await db`UPDATE assets SET view_key = ${`media/${id}/view.jpg`} WHERE id = ${id}`
      return id
    }
    const sheet = await asset(), version = randomUUID(), oldVersion = randomUUID(), unrelated = randomUUID()
    await db`INSERT INTO character_versions(id, character_id, owner_id, sheet_asset_id, document, retired_at)
      VALUES (${version}, 'hero', 'alice', ${sheet}, '{}'::jsonb, NULL), (${oldVersion}, 'hero', 'alice', ${sheet}, '{}'::jsonb, now()), (${unrelated}, 'other', 'alice', ${sheet}, '{}'::jsonb, NULL)`
    async function output(index: number, options: { status?: string; version?: string; project?: string; owner?: string; deletedAsset?: boolean; deletedGeneration?: boolean; video?: boolean } = {}) {
      const owner = options.owner ?? 'alice', generation = randomUUID(), take = randomUUID(), outputAsset = await asset(owner, options.video)
      const references = [{ characterVersionId: options.version ?? version }, { characterVersionId: options.version ?? version }]
      await db`INSERT INTO generations(id, owner_id, project_id, generator_id, draft, manifest, created_at, deleted_at)
        VALUES (${generation}, ${owner}, ${options.project ?? 'p'}, 'node', ${db.json({ mode: options.video ? 'video' : 'image', aspect: options.video ? '16:9' : '1:1' })},
          ${db.json({ references })}, ${new Date(1700000000000 + index * 1000)}, ${options.deletedGeneration ? new Date() : null})`
      await db`INSERT INTO generation_takes(id, generation_id, status, output_asset_id) VALUES (${take}, ${generation}, ${options.status ?? 'done'}, ${outputAsset})`
      if (options.deletedAsset) await db`UPDATE assets SET deleted_at = now() WHERE id = ${outputAsset}`
      return take
    }
    const first = await output(0, { version: oldVersion })
    const video = await output(1, { video: true })
    await output(2, { status: 'queued' })
    await output(3, { status: 'failed' })
    await output(4, { version: unrelated })
    await output(5, { project: 'deleted' })
    await output(6, { owner: 'bob', project: 'foreign' })
    await output(7, { deletedAsset: true })
    await output(8, { deletedGeneration: true })
    const rows = await listCharacterOutputs('alice', 'hero')
    assert.deepEqual(rows.map(row => row.id), [video, first], 'Duplicate pins cannot duplicate a take; old versions still belong to the character')
    assert.equal(rows[0]!.mode, 'video')
    assert.equal(rows[0]!.aspect, '16:9')
    assert.match(rows[0]!.previewUrl!, /^\/api\/assets\/.*\/file\?variant=preview$/)
    assert.equal(rows[0]!.viewUrl, null)
    assert.equal(rows[0]!.sourceUrl, null, 'The sheet reviewer must not use a video as an image')
    assert.match(rows[1]!.sourceUrl!, /^\/api\/assets\/.*\/file\?variant=source$/)
    assert.match(rows[1]!.viewUrl!, /^\/api\/assets\/.*\/file\?variant=view$/)
    await assert.rejects(listCharacterOutputs('bob', 'hero'), { statusCode: 404 })
    await assert.rejects(listCharacterOutputs('alice', 'foreign'), { statusCode: 404 })
    for (let index = 10; index < 71; index++) await output(index)
    assert.equal((await listCharacterOutputs('alice', 'hero')).length, 60)
    assert.ok(!(await listCharacterOutputs('alice', 'hero')).some(row => row.id === first))
    await db`UPDATE characters SET deleted_at = now() WHERE id = 'hero'`
    await assert.rejects(listCharacterOutputs('alice', 'hero'), { statusCode: 404 })
  } finally {
    await closeDb()
    if (previous === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previous
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end()
  }
})
