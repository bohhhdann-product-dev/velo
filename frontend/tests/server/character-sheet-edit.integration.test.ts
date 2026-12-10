import { approveMockIdentity } from '../fixtures/mock-identity'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import postgres from 'postgres'
import { migrate } from '../../scripts/migrate.mjs'
import { closeDb, getDb } from '../../server/utils/db'
import { applyCharacterSheet, getCharacter, updateCharacter } from '../../server/services/characters'
import { listCharacterOutputs } from '../../server/services/character-outputs'

const databaseUrl = process.env.VELA_TEST_DATABASE_URL
test('explicit character sheet adoption checks revision, ownership, completed image and current version', {
  skip: !databaseUrl && 'Set VELA_TEST_DATABASE_URL to a local PostgreSQL database',
}, async () => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_sheet_edit_${randomUUID().replaceAll('-', '')}`
  const admin = postgres(url.toString(), { max: 1, onnotice: () => {} })
  const previousEnv = { ...process.env }
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    url.searchParams.set('search_path', schema)
    process.env.DATABASE_URL = url.toString()
    await migrate(process.env.DATABASE_URL)
    const db = getDb()
    await db`INSERT INTO app_users(id) VALUES ('alice'), ('bob')`
    await approveMockIdentity('alice')
    async function asset(kind = 'generated_image', owner = 'alice') {
      const id = randomUUID()
      await db`INSERT INTO assets(id, owner_id, name, kind, mime_type, size_bytes, width, height, source_key, preview_key, sha256)
        VALUES (${id}, ${owner}, 'Fixture', ${kind}, ${kind === 'generated_video' ? 'video/mp4' : 'image/webp'}, 10, 100, 100, ${`source/${id}`}, ${`preview/${id}`}, 'fixture')`
      return id
    }
    const sheet = await asset('sheet'), source = await asset('upload'), version = randomUUID()
    const doc = { name: 'Mara', handle: 'mara', face: { photos: { front: { assetId: source } }, approved: true, notes: '' },
      body: { photos: { front: { assetId: source } }, approved: true, notes: '' }, savedAt: 1, revision: 1,
      sheetAssetId: sheet, characterVersionId: version, publishedVersionId: version }
    await db`INSERT INTO characters(id, owner_id, handle, document) VALUES ('hero', 'alice', 'mara', ${db.json(doc)})`
    await db`INSERT INTO character_versions(id, character_id, owner_id, sheet_asset_id, document) VALUES (${version}, 'hero', 'alice', ${sheet}, ${db.json(doc)})`
    await db`INSERT INTO projects(id, owner_id, title, board, viewport) VALUES ('p', 'alice', 'Sheet edit', ${db.json({ nodes: [{ type: 'reference', assetId: sheet, characterVersionId: version }] })}, '{}'::jsonb), ('foreign', 'bob', 'Other', '{}'::jsonb, '{}'::jsonb)`
    async function output(options: { owner?: string; status?: string; kind?: string; pin?: string; deleted?: boolean } = {}) {
      const owner = options.owner ?? 'alice', generation = randomUUID(), id = randomUUID()
      const result = await asset(options.kind, owner)
      await db`INSERT INTO generations(id, owner_id, project_id, generator_id, draft, manifest, deleted_at)
        VALUES (${generation}, ${owner}, ${owner === 'alice' ? 'p' : 'foreign'}, 'node', ${db.json({ mode: options.kind === 'generated_video' ? 'video' : 'image', aspect: '16:9', modelId: 'seedream-5-5' })},
          ${db.json({ references: [{ characterVersionId: options.pin ?? version, assetId: sheet }] })}, ${options.deleted ? new Date() : null})`
      await db`INSERT INTO generation_takes(id, generation_id, status, output_asset_id) VALUES (${id}, ${generation}, ${options.status ?? 'done'}, ${result})`
      return { id, result }
    }
    const candidate = await output()
    const failed = await output({ status: 'failed' }), foreign = await output({ owner: 'bob' })
    const video = await output({ kind: 'generated_video' }), deleted = await output({ deleted: true }), unrelated = await output({ pin: randomUUID() })
    const request = (takeId: string, expectedRevision = 0) => ({ takeId, expectedRevision, clientMutationId: randomUUID() })
    await assert.rejects(applyCharacterSheet('bob', 'hero', request(candidate.id)), { statusCode: 404 })
    for (const item of [failed, foreign, video, deleted, unrelated])
      await assert.rejects(applyCharacterSheet('alice', 'hero', request(item.id)), { statusCode: 409 })
    await assert.rejects(applyCharacterSheet('alice', 'hero', request(candidate.id, 99)), { statusCode: 409 })
    assert.equal((await getCharacter('alice', 'hero')).sheetAssetId, sheet, 'Rejected candidates never change the published sheet')
    assert.ok((await listCharacterOutputs('alice', 'hero')).find(item => item.id === candidate.id)?.canApplyAsSheet)
    const acceptedRequest = request(candidate.id)
    const accepted = await applyCharacterSheet('alice', 'hero', acceptedRequest)
    assert.deepEqual(await applyCharacterSheet('alice', 'hero', acceptedRequest), accepted, 'A lost success response replays the same version')
    assert.equal(accepted.sheetAssetId, candidate.result)
    assert.equal(accepted.sheetModel, 'seedream-5-5')
    assert.equal(accepted.sheetSourceTakeId, candidate.id)
    assert.notEqual(accepted.characterVersionId, version)
    assert.equal(accepted.published!.characterVersionId, accepted.characterVersionId)
    assert.equal((await db`SELECT retired_at FROM character_versions WHERE id = ${version}`)[0]!.retired_at, null, 'An existing canvas keeps its original reference')
    assert.ok((await listCharacterOutputs('alice', 'hero')).every(item => !item.canApplyAsSheet), 'Old-version takes cannot silently replace the new saved sheet')
    const next = await output({ pin: accepted.characterVersionId! })
    const edited = await updateCharacter('alice', 'hero', { character: { ...doc, body: { ...doc.body, notes: 'Unsaved new details' } }, expectedRevision: accepted.storageRevision, clientMutationId: randomUUID() })
    await assert.rejects(applyCharacterSheet('alice', 'hero', request(next.id, edited.storageRevision)), { statusCode: 409 }, 'An image edit cannot discard pending photo changes')
    assert.equal((await getCharacter('alice', 'hero')).published!.sheetAssetId, candidate.result)
  } finally {
    await closeDb()
    for (const key of Object.keys(process.env)) if (!(key in previousEnv)) delete process.env[key]
    Object.assign(process.env, previousEnv)
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end()
  }
})
