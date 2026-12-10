import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import postgres from 'postgres'
import { migrate } from '../../scripts/migrate.mjs'
import { closeDb, getDb } from '../../server/utils/db'
import { createProject } from '../../server/services/projects'
import { parseProjectCreate } from '../../server/utils/project-validation'
import { normalizeReferenceVideo, uploadReferenceVideo } from '../../server/services/media-video'
import { listAssets } from '../../server/services/media'
import { runMediaTool, withMediaFiles } from '../../server/services/audio/ffmpeg'
import { getStorage } from '../../server/services/storage'

const databaseUrl = process.env.VELA_TEST_DATABASE_URL
test('real MP4 preparation, replay and durable video-reference ownership', {
  skip: !databaseUrl && 'Set VELA_TEST_DATABASE_URL to isolated loopback PostgreSQL',
}, async () => {
  const url = new URL(databaseUrl!)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const schema = `vela_video_${randomUUID().replaceAll('-', '')}`
  const admin = postgres(url.toString(), { max: 1, onnotice: () => {} })
  const directory = await mkdtemp(join(tmpdir(), 'vela-video-'))
  const env = { ...process.env }
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    url.searchParams.set('search_path', schema)
    process.env.DATABASE_URL = url.toString(); process.env.VELA_STORAGE_DRIVER = 'local'; process.env.VELA_STORAGE_DIR = directory
    await migrate(process.env.DATABASE_URL)
    const db = getDb()
    await db`INSERT INTO app_users(id) VALUES ('video-a'), ('video-b')`
    const bytes = await withMediaFiles(async dir => {
      const output = join(dir, 'fixture.mp4')
      await runMediaTool('ffmpeg', ['-v', 'error', '-nostdin', '-threads', '1', '-f', 'lavfi', '-i', 'color=c=green:s=854x480:r=24',
        '-t', '2.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-f', 'mp4', output])
      return readFile(output)
    })
    await assert.rejects(normalizeReferenceVideo(Buffer.from('not a video'), 'video/mp4'), { statusCode: 415 })
    const mutationId = randomUUID()
    const uploaded = await uploadReferenceVideo('video-a', bytes, 'video/mp4', 'Movement.mp4', mutationId)
    const replay = await uploadReferenceVideo('video-a', bytes, 'video/mp4', 'Movement.mp4', mutationId)
    assert.equal(replay.id, uploaded.id)
    assert.equal(uploaded.durationS, 2.5)
    assert.equal(uploaded.mediaType, 'video')
    assert.match(uploaded.url, /variant=source/)
    assert.ok(uploaded.posterUrl)
    assert.equal((await listAssets('video-a'))[0]!.durationS, 2.5)
    assert.equal((await listAssets('video-b')).length, 0)
    const node = { id: 'video-ref', type: 'reference', assetKind: 'video', assetId: uploaded.id, name: 'Motion', x: 0, y: 0 }
    const input = { title: 'Video reference fixture', nodes: [node], edges: [], viewport: { x: 0, y: 0, scale: 1 }, clientMutationId: randomUUID() }
    const project = await createProject('video-a', parseProjectCreate(input))
    assert.equal((project.nodes[0] as { durationS?: number }).durationS, 2.5)
    await assert.rejects(createProject('video-b', parseProjectCreate({ ...input, clientMutationId: randomUUID() })), { statusCode: 404 })
    await assert.rejects(createProject('video-a', parseProjectCreate({ ...input, clientMutationId: randomUUID(), nodes: [{ ...node, assetKind: 'image' }] })), { data: { code: 'invalid_reference' } })
    const [asset] = await db`SELECT source_key, preview_key FROM assets WHERE id = ${uploaded.id}`
    assert.ok((await getStorage().get(asset!.source_key)).length > 0)
    assert.ok((await getStorage().get(asset!.preview_key)).length > 0)
    assert.equal((await db`SELECT count(*)::int AS count FROM assets`)[0]!.count, 1)
    const voiceId = randomUUID()
    await db`INSERT INTO assets(id, owner_id, name, kind, mime_type, size_bytes, source_key, sha256)
      VALUES (${voiceId}, 'video-a', 'Private voice', 'character_voice', 'audio/wav', 100, ${`media/${voiceId}/source.wav`}, 'fixture')`
    await assert.rejects(createProject('video-a', parseProjectCreate({ ...input, clientMutationId: randomUUID(),
      nodes: [{ ...node, assetId: voiceId, assetKind: 'image' }] })), { data: { code: 'invalid_reference' } })
  } finally {
    await closeDb(); process.env = env
    await admin`DROP SCHEMA ${admin(schema)} CASCADE`; await admin.end()
    await rm(directory, { recursive: true, force: true })
  }
})
