import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { defaultDraft, IMAGE_MODELS, LIVE_VIDEO_MODELS } from '../../app/entities/studio/catalog'
import { VOPLICA_CATALOG, voplicaCatalogModel } from '../../app/entities/studio/voplicaCatalog'
import { quoteGeneration } from '../../app/entities/studio/pricing'
import { generationCapabilities } from '../../server/services/generation/config'
import { voplicaImageRequest, voplicaProvider, voplicaVideoRequest } from '../../server/services/generation/voplica'
import { ProviderFailure, type GenerationManifest } from '../../server/services/generation/provider'
const previous = { ...process.env }
before(() => { process.env.VOPLICA_API_KEY = 'synthetic'; process.env.VELA_GENERATION_ENABLED = process.env.VELA_VOPLICA_ENABLED = 'true' })
after(() => { for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key]; Object.assign(process.env, previous) })
const unwrap = (value: any): any => value?.mapLiteral ? Object.fromEntries(Object.entries(value.mapLiteral.map).map(([key, item]) => [key, unwrap(item)]))
  : value?.listLiteral ? value.listLiteral.values.map(unwrap) : Object.values(value?.literal ?? {})[0]
const map = (values: Record<string, any>) => ({ mapLiteral: { map: values } })
const str = (value: string) => ({ literal: { stringValue: value } })
function manifest(id = 'voplica-krea-2'): GenerationManifest {
  const model = voplicaCatalogModel(id)!
  return { provider: 'voplica', providerModel: model.variant, providerWorkflow: model.workflow,
    draft: { ...defaultDraft(), mode: model.mode, modelId: id, count: 4 }, prompt: 'A quiet forest', references: [] }
}
const ref = { nodeId: 'ref', assetId: 'asset', role: 'reference_image' as const, name: 'ref1' }

test('all 16 public image/video base models and the selected Eros variant are visible without invented prices', () => {
  assert.equal(VOPLICA_CATALOG.length, 17)
  assert.equal(VOPLICA_CATALOG.filter(model => model.mode === 'image').length, 11)
  assert.equal(new Set(VOPLICA_CATALOG.map(model => model.id)).size, 17)
  const caps = generationCapabilities()
  for (const model of VOPLICA_CATALOG) {
    assert.ok((model.mode === 'image' ? IMAGE_MODELS : LIVE_VIDEO_MODELS).some(item => item.value === model.id))
    assert.ok((model.mode === 'image' ? caps.imageModels! : caps.videoModels).includes(model.id))
    assert.equal(quoteGeneration(manifest(model.id).draft), null)
    if (model.recipe === 'unverified-video') {
      assert.equal(caps.modelSettings![model.id]!.enabled, false)
      assert.match(caps.modelSettings![model.id]!.reason!, /settings are being verified/)
      assert.throws(() => voplicaVideoRequest(manifest(model.id), [], 'take'), ProviderFailure)
    }
  }
  assert.equal(voplicaCatalogModel('__proto__'), undefined)
})

test('image contracts select the exact workflow/envelope and execute one output per take', () => {
  for (const model of VOPLICA_CATALOG.filter(model => model.mode === 'image')) {
    for (const quality of ['1k', '2k'] as const) {
      const m = manifest(model.id); m.draft.imageQuality = quality
      const request = voplicaImageRequest(m, [], 'take-unique')
      const input = unwrap(request.workflowInput.main ?? request.workflowInput.data)
      assert.equal(request.workflowVariantId, model.workflow)
      assert.equal(input.base_model_id, model.variant)
      assert.equal(input.num_images, 1)
      assert.equal(input.generation_mode, 1)
      assert.equal(input.width, quality === '1k' ? 1024 : 2048)
      assert.equal(request.visibility, 'PRIVATE')
      assert.equal(request.contentPublishPolicy.publishStage, 'STAGE_NONE')
      assert.match(request.idempotencyKey, /^vela_[a-f0-9]{24}$/)
      if (model.recipe === 'image-gpu') assert.deepEqual(Object.keys(request.workflowInput), ['main'], 'No upscale or enhancement is requested')
      else assert.deepEqual(Object.keys(request.workflowInput), ['data'])
    }
  }
})

test('image references enforce model capability, count, role, immutable model/workflow and file identity', () => {
  for (const id of ['voplica-krea-2', 'voplica-nano-banana-2-1', 'voplica-minimax-h3-image']) {
    const m = { ...manifest(id), references: [ref] }
    const request = voplicaImageRequest(m, ['file1'], 'take')
    const input = unwrap(request.workflowInput.main ?? request.workflowInput.data)
    assert.equal(input.generation_mode, 3)
    assert.equal(input.references[0].file.file_id, 'file1')
    for (const wrong of [ { ...m, providerModel: 'wrong' }, { ...m, providerWorkflow: 'wrong' },
      { ...m, references: [{ ...ref, role: 'first_frame' as const }] } ]) assert.throws(() => voplicaImageRequest(wrong, ['file1'], 'take'), ProviderFailure)
    assert.throws(() => voplicaImageRequest(m, [], 'take'), ProviderFailure)
    assert.throws(() => voplicaImageRequest(m, ['file/invalid'], 'take'), ProviderFailure)
    assert.throws(() => voplicaImageRequest({ ...m, references: Array(7).fill(ref) }, Array(7).fill('file'), 'take'), ProviderFailure)
  }
  for (const id of ['voplica-z-image-turbo', 'voplica-z-image-base', 'voplica-qwen-image-2512'])
    assert.throws(() => voplicaImageRequest({ ...manifest(id), references: [ref] }, ['file1'], 'take'), ProviderFailure)
})

test('async image submission has a stable take key and ambiguous replies are never retried', async () => {
  for (const mode of ['ok', 'lost', 'bad-id']) {
    let calls = 0
    const provider = voplicaProvider((async (_url, options) => {
      calls++; assert.equal(JSON.parse(String(options?.body)).workflowVariantId, manifest().providerWorkflow)
      if (mode === 'lost') throw new Error('Synthetic connection loss')
      return Response.json(mode === 'ok' ? { workflowExecutionId: 'run' } : {})
    }) as typeof fetch)
    if (mode === 'ok') assert.equal(await provider.startImage!(manifest(), [], 'take'), 'run')
    else await assert.rejects(provider.startImage!(manifest(), [], 'take'), (error: any) => error.outcome === 'unknown')
    assert.equal(calls, 1)
  }
})

test('poll consumes the correct final image output and rejects wrong MIME, partitions, oversized bytes and cross-model manifests', async () => {
  for (const id of ['voplica-krea-2', 'voplica-nano-banana-pro']) {
    const m = manifest(id)
    const output = id === 'voplica-krea-2' ? { refined: map({ image_info: map({ id: str('image-file') }) }) }
      : { data: map({ inference_output: map({ image: map({ id: str('image-file') }) }) }) }
    const file: any = { id: 'image-file', uri: 'https://cdn.example.test/image.png', mimeType: 'IMAGE_PNG', sizeBytes: '1000', uriPartition: 'SINGLE_FILE' }
    const provider = voplicaProvider((async url => Response.json(String(url).endsWith('GetWorkflowExecution')
      ? { workflowExecution: { status: 'COMPLETED', creditsNetChargedMilli: '123' }, workflowOutput: output } : { file })) as typeof fetch)
    const result = await provider.poll('run', m)
    assert.equal(result.status, 'succeeded')
    if (result.status === 'succeeded') assert.equal(result.output.mode, 'image')
    assert.equal(result.usage?.netChargedMilli, '123')
    for (const [key, value] of [['mimeType', 'VIDEO_MP4'], ['uriPartition', 'RANGED_FILE_PARTS'], ['sizeBytes', String(32 * 1024 * 1024 + 1)], ['id', 'wrong']]) {
      const old = file[key!]; file[key!] = value
      await assert.rejects(provider.poll('run', m), ProviderFailure)
      file[key!] = old
    }
    await assert.rejects(provider.poll('run', { ...m, providerModel: 'wrong' }), ProviderFailure)
    await assert.rejects(provider.poll('run', { ...m, draft: { ...m.draft, mode: 'video' } }), ProviderFailure)
    const wrongMode = await provider.poll('run')
    assert.equal(wrongMode.status, 'failed', 'Image paths cannot masquerade as a completed video')
  }
})
