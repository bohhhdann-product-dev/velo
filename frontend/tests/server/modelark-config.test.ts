import assert from 'node:assert/strict'
import test from 'node:test'
import { generationCapabilities, generationConfig, modelArkModelConfig } from '../../server/services/generation/config'
import { MODELARK_BASE_URL, MODELARK_VIDEO_MODELS } from '../../server/services/generation/modelark-models'
import { capabilitiesForModel, normalizeModelDraft } from '../../app/entities/studio/generation'
import { defaultDraft, LIVE_VIDEO_MODELS } from '../../app/entities/studio/catalog'

const ENV_KEYS = ['ARK_API_KEY', 'ARK_BASE_URL', 'ARK_IMAGE_MODEL', 'ARK_VIDEO_MODEL',
  'VELA_GENERATION_ENABLED', 'VELA_VOPLICA_ENABLED', 'VOPLICA_API_KEY', ...MODELARK_VIDEO_MODELS.map(model => model.env)]

function withConfiguredArk(run: () => void) {
  const saved = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]))
  try {
    for (const key of ENV_KEYS) delete process.env[key]
    process.env.ARK_API_KEY = 'synthetic-model-config-key'
    process.env.VELA_GENERATION_ENABLED = 'true'
    run()
  } finally {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }
}

test('each Seedance model selects its own provider ID and publishes its own live limits', () => withConfiguredArk(() => {
  const config = generationConfig()
  const capabilities = generationCapabilities()
  assert.equal(config.baseUrl, MODELARK_BASE_URL)
  assert.equal(config.modelArkEnabled, true)
  for (const model of MODELARK_VIDEO_MODELS) {
    assert.deepEqual(modelArkModelConfig(model.id, config), { providerModel: model.providerModel, configured: true, enabled: true })
    assert.ok(capabilities.videoModels.includes(model.id))
    assert.ok(LIVE_VIDEO_MODELS.some(option => option.value === model.id))
    const selected = capabilitiesForModel(capabilities, { modelId: model.id })
    assert.deepEqual(selected.videoQualities, ['480p', '720p'])
    assert.deepEqual(selected.videoDuration, { min: 4, max: model.maxDuration, step: 1 })
    assert.equal(selected.maxVideoReferences, model.maxReferences)
    assert.equal(selected.characterVideo, false)
    const draft = { ...defaultDraft(), mode: 'video' as const, modelId: model.id, durationS: 30, prompt: 'Keep the prompt', referenceId: 'keep-reference' }
    const normalized = normalizeModelDraft(draft, capabilities)
    assert.equal(normalized.durationS, model.maxDuration)
    assert.equal(normalized.prompt, draft.prompt)
    assert.equal(normalized.referenceId, draft.referenceId)
    assert.equal(normalizeModelDraft({ ...draft, durationS: 3 }, capabilities).durationS, 4)
    assert.equal(normalizeModelDraft({ ...draft, durationS: 6.4 }, capabilities).durationS, 6)
  }
  assert.equal(modelArkModelConfig('missing-model', config), undefined)
  assert.equal(modelArkModelConfig('constructor', config), undefined)
}))

test('per-model empty or invalid overrides disable only the affected model', () => withConfiguredArk(() => {
  for (const selected of MODELARK_VIDEO_MODELS) {
    for (const invalid of ['', ' ', 'unknown-model', 'ep-', 'ep-local/escape', MODELARK_VIDEO_MODELS.find(model => model.id !== selected.id)!.providerModel]) {
      process.env[selected.env] = invalid
      const config = generationConfig()
      const capabilities = generationCapabilities()
      assert.equal(modelArkModelConfig(selected.id, config)?.enabled, false, `${selected.id}: ${invalid}`)
      assert.equal(capabilitiesForModel(capabilities, { modelId: selected.id }).enabled, false)
      assert.match(capabilitiesForModel(capabilities, { modelId: selected.id }).reason!, /not connected/)
      assert.equal(modelArkModelConfig('seedream-5-pro', config)?.enabled, true)
      for (const other of MODELARK_VIDEO_MODELS.filter(model => model.id !== selected.id))
        assert.equal(modelArkModelConfig(other.id, config)?.enabled, true, `unrelated ${other.id} stays available`)
    }
    delete process.env[selected.env]
  }
  process.env.ARK_IMAGE_MODEL = 'invalid-image-model'
  assert.equal(modelArkModelConfig('seedream-5-pro')?.enabled, false)
  assert.equal(modelArkModelConfig('seedance-2-0')?.enabled, true)
}))

test('endpoint overrides are independent and the existing 2.5 override remains compatible', () => withConfiguredArk(() => {
  process.env.ARK_VIDEO_MODEL = 'ep-existing-25'
  assert.equal(generationConfig().videoModel, 'ep-existing-25')
  process.env.ARK_SEEDANCE_2_5_MODEL = 'ep-new-25'
  assert.equal(generationConfig().videoModel, 'ep-new-25')
  process.env.ARK_SEEDANCE_2_5_MODEL = ''
  assert.equal(modelArkModelConfig('seedance-2-5')?.enabled, false, 'an explicit empty override never falls back to the legacy ID')
  delete process.env.ARK_SEEDANCE_2_5_MODEL
  process.env.ARK_VIDEO_MODEL = ''
  assert.equal(modelArkModelConfig('seedance-2-5')?.enabled, false)
  for (const model of MODELARK_VIDEO_MODELS) {
    process.env[model.env] = `ep-local-${model.id}`
    assert.deepEqual(modelArkModelConfig(model.id), { providerModel: `ep-local-${model.id}`, configured: true, enabled: true })
  }
}))

test('only trusted credentials enable new submissions; disabling models preserves the polling connection', () => withConfiguredArk(() => {
  process.env.VELA_GENERATION_ENABLED = 'false'
  assert.equal(generationConfig().modelArkConfigured, true)
  assert.equal(generationConfig().modelArkEnabled, false)
  assert.match(capabilitiesForModel(generationCapabilities(), { modelId: 'seedance-2-0' }).reason!, /paused/)
  process.env.VELA_GENERATION_ENABLED = 'true'
  process.env.ARK_IMAGE_MODEL = ''
  for (const model of MODELARK_VIDEO_MODELS) process.env[model.env] = ''
  assert.equal(generationConfig().modelArkConfigured, true, 'accepted tasks can still be polled after new submissions are disabled')
  assert.equal(generationConfig().modelArkEnabled, false)
  for (const key of ['ARK_IMAGE_MODEL', ...MODELARK_VIDEO_MODELS.map(model => model.env)]) delete process.env[key]
  for (const base of ['https://untrusted.example/api/v3', `${MODELARK_BASE_URL}.evil.example`, 'http://ark.ap-southeast.bytepluses.com/api/v3']) {
    process.env.ARK_BASE_URL = base
    const config = generationConfig()
    assert.equal(config.modelArkConfigured, false)
    assert.equal(config.modelArkEnabled, false)
    assert.ok(Object.values(config.modelArkModels).every(model => !model.enabled))
  }
  delete process.env.ARK_BASE_URL
  process.env.ARK_API_KEY = ' '
  assert.equal(generationConfig().modelArkConfigured, false)
  assert.equal(generationCapabilities().enabled, false)
}))
