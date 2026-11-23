import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDraft } from '../../app/entities/studio/catalog'
import { quoteGeneration, PRICING_VERSION } from '../../app/entities/studio/pricing'

test('Seedance prices use model-specific 480p dimensions and freeze the displayed retail quote', () => {
  const draft = { ...defaultDraft(), mode: 'video' as const, modelId: 'seedance-2-0', aspect: '16:9' as const,
    videoQuality: '480p' as const, durationS: 5, count: 1 }
  const wide = quoteGeneration(draft)!
  assert.equal(wide.version, PRICING_VERSION)
  assert.equal(wide.providerCostUsd, 0.35154) // 864 * 496 * 24 / 1024 * 5 * $7/M
  assert.equal(wide.totalTokens, 616)
  assert.equal(quoteGeneration({ ...draft, aspect: '9:16' })!.totalTokens, 616)
  assert.equal(quoteGeneration({ ...draft, aspect: '1:1' })!.totalTokens, 588)
  assert.equal(quoteGeneration({ ...draft, modelId: 'seedance-2-0-fast' })!.totalTokens, 493)
  assert.equal(quoteGeneration({ ...draft, modelId: 'seedance-2-0-mini' })!.totalTokens, 308)
  assert.equal(quoteGeneration({ ...draft, modelId: 'seedance-2-5-flash' })!.totalTokens, 589)
  assert.equal(quoteGeneration({ ...draft, modelId: 'seedance-2-5' })!.totalTokens, 900)
  assert.equal(quoteGeneration({ ...draft, count: 4 }, 9)!.totalTokens, wide.totalTokens * 4)
  assert.equal(quoteGeneration(draft, 9)!.referenceSurchargeTokens, 0, 'Still image references are not video input')
  assert.equal(quoteGeneration(draft, 0, 25)!.totalTokens, 462)
  assert.equal(quoteGeneration({ ...draft, videoQuality: '720p' })!.totalTokens, 1323)
  assert.equal(quoteGeneration({ ...draft, durationS: 16 }), null)
  assert.equal(quoteGeneration({ ...draft, modelId: 'seedance-2-5-flash', durationS: 30 })?.estimated, true)
})
