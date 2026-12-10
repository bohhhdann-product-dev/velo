import assert from 'node:assert/strict'
import test from 'node:test'
import { modelArkInputs } from '../../server/services/generation/modelark-inputs'
import { videoRequest } from '../../server/services/generation/modelark'
import { quoteManifest } from '../../server/services/generation/video-references'
import type { GenerationManifest, GenerationReference } from '../../server/services/generation/provider'

const draft: GenerationManifest['draft'] = { modelId: 'seedance-2-5', mode: 'video', trial: false, prompt: '', aspect: '16:9',
  imageQuality: '1k', videoQuality: '480p', durationS: 5, count: 1, referenceId: null }
test('mixed video, image and frame inputs preserve media roles and separate mention indexes', () => {
  const sources: Array<GenerationReference & { handle: string }> = [
    { nodeId: 'v', assetId: 'video', role: 'reference_video', durationS: 4, handle: 'motion' },
    { nodeId: 'i', assetId: 'image', role: 'reference_image', handle: 'look' },
    { nodeId: 'e', assetId: 'end', role: 'last_frame', handle: 'ending' },
  ]
  const prepared = modelArkInputs('Follow @motion with @look; end near @ending', sources, true)
  assert.equal(prepared.prompt, 'Image 2 is the last frame.\nFollow video 1 with image 1; end near image 2')
  assert.deepEqual(prepared.references.map(r => r.role), ['reference_video', 'reference_image', 'reference_image'])
  const body = videoRequest({ draft, providerModel: 'synthetic', ...prepared }, ['https://video.invalid/one', 'image1', 'image2'], ['voice'])
  assert.deepEqual(body.content[1], { type: 'video_url', video_url: { url: 'https://video.invalid/one' }, role: 'reference_video' })
  assert.deepEqual(body.content.at(-1), { type: 'audio_url', audio_url: { url: 'voice' }, role: 'reference_audio' })
  assert.equal(body.ratio, '16:9')
  assert.throws(() => videoRequest({ draft, providerModel: 'synthetic', prompt: '', references: [sources[0]!, { ...sources[2]!, role: 'first_frame' }] }, ['v', 'i']))
})

test('video-input quotes require the verified minimum and account for actual input duration', () => {
  const old = process.env.ARK_VIDEO_INPUT_MINIMUM_TOKENS
  const manifest: GenerationManifest = { draft, providerModel: 'synthetic', prompt: '',
    references: [{ nodeId: 'v', assetId: 'video', role: 'reference_video', durationS: 4 }] }
  try {
    delete process.env.ARK_VIDEO_INPUT_MINIMUM_TOKENS
    assert.throws(() => quoteManifest(manifest, 0), { data: { code: 'video_pricing_unavailable' } })
    process.env.ARK_VIDEO_INPUT_MINIMUM_TOKENS = JSON.stringify({ 'seedance-2-5:480p:16:9:5': 100_000 })
    const short = quoteManifest(manifest, 0)!
    assert.equal(short.providerCostUsd, 0.64)
    assert.equal(short.totalTokens, 1120)
    manifest.references[0]!.durationS = 15
    const longer = quoteManifest(manifest, 0)!
    assert.ok(longer.totalTokens > short.totalTokens)
    assert.equal(quoteManifest(manifest, 20)!.totalTokens, Math.ceil(longer.totalTokens * 0.8))
    manifest.draft = { ...draft, videoQuality: '720p' }
    assert.throws(() => quoteManifest(manifest, 0), { data: { code: 'video_pricing_unavailable' } })
  } finally { if (old === undefined) delete process.env.ARK_VIDEO_INPUT_MINIMUM_TOKENS; else process.env.ARK_VIDEO_INPUT_MINIMUM_TOKENS = old }
})
