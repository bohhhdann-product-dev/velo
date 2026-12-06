import assert from 'node:assert/strict'
import test from 'node:test'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { audioConfig, quoteAudio, soundtrackRequest, seedAudioProvider, audioScriptPrefill, validateAudioScript, SEED_AUDIO_MODEL } from '../../server/services/audio/provider'
import { mediaToolPath, mediaToolsAvailable, runMediaTool, withMediaFiles, normalizeVoice, replaceSoundtrack, probeMedia, audioDemuxer } from '../../server/services/audio/ffmpeg'
const validOutput = 'https://ark-content-generation-v2-ap-southeast-1.tos-ap-southeast-1.volces.com/audio.wav'

test('native tools resolve lazily with explicit paths first and missing packages do not crash readiness', async () => {
  const previous = process.env.VELA_FFMPEG_PATH
  try {
    delete process.env.VELA_FFMPEG_PATH
    assert.equal(mediaToolPath('ffmpeg', () => { throw Object.assign(new Error('missing'), { code: 'MODULE_NOT_FOUND' }) }), 'ffmpeg')
    assert.equal(mediaToolPath('ffmpeg', () => '/missing/bundled/ffmpeg'), 'ffmpeg')
    process.env.VELA_FFMPEG_PATH = '/missing/explicit/vela-ffmpeg'
    assert.equal(mediaToolPath('ffmpeg', () => { assert.fail('An explicit path must not load a package') }), '/missing/explicit/vela-ffmpeg')
    await assert.rejects(runMediaTool('ffmpeg', ['-version']), { message: 'audio_tools_unavailable' })
    assert.equal(await mediaToolsAvailable(), false)
  } finally {
    if (previous === undefined) delete process.env.VELA_FFMPEG_PATH
    else process.env.VELA_FFMPEG_PATH = previous
  }
})

test('audio quote uses the published video-reference rate, 75% markup and whole wallet tokens', () => {
  assert.equal(quoteAudio(6000).totalTokens, 158)
  assert.equal(quoteAudio(60000).totalTokens, 1575)
  assert.equal(quoteAudio(6000, 20).totalTokens, 127)
  assert.equal(quoteAudio(6000, 100).totalTokens, 0)
  assert.throws(() => quoteAudio(3999))
  assert.throws(() => quoteAudio(6000, -1))
})
test('audio request preserves script, names roles and enforces reference and prompt limits', () => {
  const script = 'Mara says "Hello." No music.'
  assert.equal(soundtrackRequest(SEED_AUDIO_MODEL, script, 'https://example.com/video.mp4').content[0]!.text, script)
  assert.match(audioScriptPrefill(script), /Mara says "Hello\." No music\./)
  assert.throws(() => validateAudioScript(' '.repeat(3)))
  assert.throws(() => validateAudioScript('😀'.repeat(10001)))
  assert.throws(() => soundtrackRequest(SEED_AUDIO_MODEL, script, 'http://localhost/video.mp4'))
  assert.throws(() => soundtrackRequest(SEED_AUDIO_MODEL, script, 'https://example.com/video.mp4', ['https://attacker.com/audio']))
})
test('provider never retries an ambiguous paid POST or accepts an untrusted output URL', async () => {
  const env = { ...process.env }
  try {
    process.env.ARK_API_KEY = 'synthetic'; process.env.VELA_GENERATION_ENABLED = 'true'; process.env.VELA_AUDIO_ENABLED = 'true'
    const input = { model: SEED_AUDIO_MODEL, script: 'Footsteps, no music.', videoUrl: 'https://example.com/video.mp4', voiceUrls: [] }
    let calls = 0
    const broken = seedAudioProvider(async () => { calls++; throw new Error('socket lost') })
    await assert.rejects(broken.create(input), { outcome: 'unknown', code: 'audio_submission_unknown' }); assert.equal(calls, 1)
    const refused = seedAudioProvider(async () => new Response(JSON.stringify({ error: { code: 'InputSensitiveContentDetected' } }), { status: 400 }))
    await assert.rejects(refused.create(input), { outcome: 'rejected', code: 'InputSensitiveContentDetected' })
    const forged = seedAudioProvider(async () => new Response(JSON.stringify({ content: { audios: [{ url: 'https://127.0.0.1/file' }] }, usage: { duration_ms: 6000 } })))
    await assert.rejects(forged.create(input), { outcome: 'unknown', code: 'audio_invalid_output_origin' })
    const good = seedAudioProvider(async () => new Response(JSON.stringify({ content: { audios: [{ url: validOutput }] }, usage: { duration_ms: 6000 } })))
    assert.deepEqual(await good.create(input), { url: validOutput, durationMs: 6000 })
    process.env.VELA_AUDIO_ENABLED = 'false'; assert.equal(audioConfig().enabled, false)
    await assert.rejects(good.create(input), { code: 'audio_disabled' })
  } finally { process.env = env }
})
test('real media tools normalize voice and replace only the soundtrack with duration preserved', async () => {
  await withMediaFiles(async dir => {
    const voice = join(dir, 'voice.wav'), source = join(dir, 'source.mp4')
    await runMediaTool('ffmpeg', ['-v','error','-f','lavfi','-i','sine=frequency=440:duration=12','-c:a','pcm_s16le', voice])
    const normalized = await normalizeVoice(await readFile(voice))
    assert.equal(normalized.durationMs, 10000); assert.equal(audioDemuxer(normalized.bytes), 'wav')
    const short = join(dir, 'short.wav')
    await runMediaTool('ffmpeg', ['-v','error','-f','lavfi','-i','sine=frequency=440:duration=1','-c:a','pcm_s16le', short])
    await assert.rejects(normalizeVoice(await readFile(short)), {statusCode:400,data:{code:'voice_too_short'}})
    await runMediaTool('ffmpeg', ['-v','error','-f','lavfi','-i','color=c=green:s=640x360:d=4:r=24','-f','lavfi','-i','sine=frequency=220:duration=4','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest', source])
    const video = await readFile(source), mixed = await replaceSoundtrack(video, normalized.bytes)
    assert.equal(mixed.width,640); assert.equal(mixed.height,360); assert.equal(mixed.durationMs,4000)
    const result = join(dir,'result.mp4'); await import('node:fs/promises').then(fs => fs.writeFile(result,mixed.bytes))
    const facts = await probeMedia(result); assert.ok(Math.abs(facts.durationMs-4000) < 50)
    const hashes = await Promise.all([source,result].map(path => runMediaTool('ffmpeg',['-v','error','-i',path,'-map','0:v:0','-c:v','copy','-f','hash','-hash','sha256','-'])))
    assert.equal(hashes[0],hashes[1], 'The compressed video packets must be unchanged')
  })
  await assert.rejects(normalizeVoice(Buffer.from('not audio')), { statusCode:400 })
})
