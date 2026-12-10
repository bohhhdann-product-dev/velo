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
import { uploadImage, deleteAsset } from '../../server/services/media'
import { createProject } from '../../server/services/projects'
import { parseProjectCreate } from '../../server/utils/project-validation'
import { referenceReportTargets, reportReference, resolveReferenceReport, takeRefusal } from '../../server/services/reference-reports'

test('only explicit model refusals are reportable, not infrastructure or unresolved submissions', () => {
  for (const code of ['provider_connection_lost', 'submission_unknown', 'invalid_input', 'asset_unreachable', 'Unauthorized', 'rate_limited', 'output_expired'])
    assert.equal(takeRefusal('failed', code), null)
  assert.equal(takeRefusal('failed', 'InputImageSensitiveContentDetected.PrivacyInformation'), 'reference')
  assert.equal(takeRefusal('failed', 'OutputVideoSensitiveContentDetected'), 'moderation')
  assert.equal(takeRefusal('failed', 'OutputAudioSensitiveContentDetected'), 'sound')
  assert.equal(takeRefusal('failed', 'OutputAudioSensitiveContentDetected.PolicyViolation'), 'sound')
  assert.equal(takeRefusal('failed', 'InputAudioSensitiveContentDetected.PolicyViolation'), 'reference')
  assert.equal(takeRefusal('unknown', 'OutputAudioSensitiveContentDetected.PolicyViolation'), null)
  assert.equal(takeRefusal('failed', 'OutputAudioUnexpectedFailure'), null)
  assert.equal(takeRefusal('done', 'moderated'), null)
  assert.equal(takeRefusal('running', 'face_rejected'), null)
})

const databaseUrl = process.env.VELA_TEST_DATABASE_URL
test('reports use frozen take references, enforce ownership, deduplicate races and refuse network failures', {
  skip: !databaseUrl && 'Set VELA_TEST_DATABASE_URL to isolated loopback PostgreSQL',
}, async () => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_report_${randomUUID().replaceAll('-', '')}`
  const admin = postgres(url.toString(), { max: 1, onnotice: () => {} })
  const directory = await mkdtemp(join(tmpdir(), 'vela-report-'))
  const env = { ...process.env }
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    url.searchParams.set('search_path', schema)
    process.env.DATABASE_URL = url.toString()
    process.env.VELA_STORAGE_DRIVER = 'local'
    process.env.VELA_STORAGE_DIR = directory
    await migrate(process.env.DATABASE_URL)
    const db = getDb()
    await db`INSERT INTO app_users(id) VALUES ('report-a'), ('report-b')`
    const bytes = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#abcdef' } }).png().toBuffer()
    const asset = await uploadImage('report-a', bytes, 'image/png', 'Reference')
    const other = await uploadImage('report-a', bytes, 'image/png', 'Not used')
    const project = await createProject('report-a', parseProjectCreate({ title: 'Report fixture', nodes: [], edges: [],
      viewport: { x: 0, y: 0, scale: 1 }, clientMutationId: randomUUID() }))
    const generationId = randomUUID(), takeId = randomUUID()
    await db`INSERT INTO generations(id, owner_id, project_id, generator_id, draft, manifest)
      VALUES (${generationId}, 'report-a', ${project.id}, 'fixture', '{}', ${db.json({ references: [{ assetId: asset.id }] })})`
    await db`INSERT INTO generation_takes(id, generation_id, status, error_code)
      VALUES (${takeId}, ${generationId}, 'failed', 'OutputVideoSensitiveContentDetected')`
    const targets = await referenceReportTargets('report-a', generationId, takeId)
    assert.equal(targets.eligible, true)
    assert.deepEqual(targets.targets.map(t => t.assetId), [asset.id])
    await assert.rejects(reportReference('report-b', generationId, takeId, { assetId: asset.id }), { statusCode: 404 })
    await assert.rejects(referenceReportTargets('report-b', generationId, takeId), { statusCode: 404 })
    await assert.rejects(reportReference('report-a', generationId, takeId, { assetId: other.id }), { data: { code: 'not_a_reference' } })
    const [first, second] = await Promise.all([1, 2].map(() => reportReference('report-a', generationId, takeId, { assetId: asset.id, note: 'Please review' })))
    assert.equal(first.id, second.id)
    assert.equal((await referenceReportTargets('report-a', generationId, takeId)).targets[0]!.reported, true)
    await assert.rejects(deleteAsset('report-a', asset.id), { data: { code: 'asset_in_use' } })
    assert.equal((await resolveReferenceReport(first.id)).status, 'resolved')
    const reopened = await reportReference('report-a', generationId, takeId, { assetId: asset.id })
    assert.notEqual(reopened.id, first.id)
    await db`UPDATE generation_takes SET error_code = 'OutputAudioSensitiveContentDetected.PolicyViolation' WHERE id = ${takeId}`
    assert.equal((await referenceReportTargets('report-a', generationId, takeId)).eligible, false)
    await assert.rejects(reportReference('report-a', generationId, takeId, { assetId: asset.id }), { data: { code: 'not_refused' } })
    await db`UPDATE generation_takes SET error_code = 'provider_connection_lost' WHERE id = ${takeId}`
    assert.equal((await referenceReportTargets('report-a', generationId, takeId)).eligible, false)
    await assert.rejects(reportReference('report-a', generationId, takeId, { assetId: asset.id }), { data: { code: 'not_refused' } })
    assert.equal((await db`SELECT count(*)::int AS count FROM studio_reference_reports`)[0]!.count, 2)
  } finally {
    await closeDb()
    process.env = env
    await admin`DROP SCHEMA ${admin(schema)} CASCADE`
    await admin.end()
    await rm(directory, { recursive: true, force: true })
  }
})
