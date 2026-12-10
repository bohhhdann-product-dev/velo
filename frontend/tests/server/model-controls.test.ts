import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDraft } from '../../app/entities/studio/catalog'
import { capabilitiesForModel, normalizeModelDraft } from '../../app/entities/studio/generation'
import { quoteGeneration } from '../../app/entities/studio/pricing'
import { SEEDANCE_VIDEO_MODELS } from '../../app/entities/studio/videoInputs'
import { generationCapabilities } from '../../server/services/generation/config'
import { modelArkInputs, stillGuidance } from '../../server/services/generation/modelark-inputs'
import { videoRequest, imageRequest } from '../../server/services/generation/modelark'
import { voplicaVideoRequest } from '../../server/services/generation/voplica'
import { VOPLICA_MODELS, VOPLICA_WORKFLOW } from '../../server/services/generation/voplica-config'
import type { GenerationManifest, GenerationReference } from '../../server/services/generation/provider'
import { parseProjectCreate } from '../../server/utils/project-validation'

const draft = { ...defaultDraft(), mode: 'video' as const, modelId: 'seedance-2-5', aspect: '16:9' as const, count: 1 }
const reference = (nodeId: string, assetId: string, role: GenerationReference['role'] = 'reference_image') => ({ nodeId, assetId, role, handle: nodeId })
const manifest = (sources: ReturnType<typeof reference>[], prompt = '', overrides = {}): GenerationManifest => ({
  draft: { ...draft, ...overrides }, providerModel: 'ep-synthetic-endpoint', ...modelArkInputs(prompt, sources, true),
})
const payload = (value: GenerationManifest) => videoRequest(value, value.references.map(item => `https://synthetic.invalid/${item.assetId}`))

test('sound is opt-in per provider; omitted legacy values retain audio and explicit off reaches ModelArk', () => {
  const caps = generationCapabilities()
  for (const modelId of SEEDANCE_VIDEO_MODELS) {
    assert.equal(capabilitiesForModel(caps, { modelId }).sound, true)
    assert.equal(capabilitiesForModel(caps, { modelId }).mixedFrames, true)
    for (const sound of [undefined, true, false]) {
      const request = payload(manifest([], 'A forest', { modelId, sound }))
      assert.equal(request.generate_audio, sound ?? true)
    }
    assert.equal(quoteGeneration({ ...draft, modelId, sound: false }, 3)?.totalTokens,
      quoteGeneration({ ...draft, modelId, sound: true }, 0)?.totalTokens, 'Sound and still references do not add an invented fee')
  }
  for (const modelId of ['minimax-h3', 'h3-eros-max', 'unknown-model']) {
    assert.equal(capabilitiesForModel(caps, { modelId }).sound, false)
    assert.equal(capabilitiesForModel(caps, { modelId }).mixedFrames, false)
  }
  assert.equal(normalizeModelDraft({ ...draft, sound: false }, caps).sound, false)
  assert.equal(normalizeModelDraft(draft, caps).sound, true)
  assert.equal(normalizeModelDraft({ ...draft, modelId: 'minimax-h3', sound: false }, caps).sound, undefined)
})

test('mixed inputs order frames around references and number every mention after ordering', () => {
  const value = manifest([reference('end', 'closing', 'last_frame'), reference('place', 'landscape'),
    reference('start', 'opening', 'first_frame'), reference('alias', 'landscape')], '@place beside @alias, beginning at @start and ending at @end')
  assert.deepEqual(value.references.map(item => [item.assetId, item.role]), [
    ['opening', 'reference_image'], ['landscape', 'reference_image'], ['closing', 'reference_image'],
  ])
  assert.equal(value.prompt, 'Image 1 is the first frame.\nImage 3 is the last frame.\nimage 2 beside image 2, beginning at image 1 and ending at image 3')
  const request = payload(value)
  assert.equal(request.ratio, '16:9')
  assert.equal(request.omni_reference_task_type, 'reference')
  assert.deepEqual(request.content.slice(1).map(item => 'role' in item ? item.role : null), ['reference_image', 'reference_image', 'reference_image'])
  assert.equal(quoteGeneration(value.draft, value.references.length)?.referenceSurchargeTokens, 0)
})

test('end alone and end with references become approximate; same frame asset uses one omni slot', () => {
  const alone = manifest([reference('end', 'closing', 'last_frame')])
  assert.equal(alone.prompt, 'Image 1 is the last frame.')
  assert.equal(alone.references[0]?.role, 'reference_image')
  assert.equal(payload(alone).ratio, '16:9')
  const shared = manifest([reference('end', 'same', 'last_frame'), reference('place', 'landscape'), reference('start', 'same', 'first_frame')])
  assert.equal(shared.references.length, 2)
  assert.equal(shared.prompt, 'Image 1 is the first frame.\nImage 1 is the last frame.')
  const endWithRefs = manifest([reference('end', 'closing', 'last_frame'), reference('place', 'landscape')])
  assert.deepEqual(endWithRefs.references.map(item => item.assetId), ['landscape', 'closing'])
  assert.equal(endWithRefs.prompt, 'Image 2 is the last frame.')
})

test('exact frames keep both roles and adaptive ratio, including identical first and last images', () => {
  const exact = manifest([reference('end', 'same', 'last_frame'), reference('start', 'same', 'first_frame')], 'A loop')
  assert.deepEqual(exact.references.map(item => item.role), ['first_frame', 'last_frame'])
  assert.equal(exact.prompt, 'A loop')
  assert.equal(payload(exact).ratio, 'adaptive')
  assert.equal(payload(exact).omni_reference_task_type, undefined)
  assert.throws(() => videoRequest({ ...exact, references: [reference('end', 'same', 'last_frame')] }, ['url']), /invalid_reference_mode/)
  assert.throws(() => videoRequest({ ...exact, references: [...exact.references, reference('ref', 'other')] }, ['first', 'last', 'ref']), /invalid_reference_mode/)
})

test('deduplicated images retain their character identity regardless of source order or frame priority', () => {
  const ordinary = reference('picture', 'shared')
  const character = { ...reference('hero', 'shared'), characterVersionId: 'hero-version' }
  for (const sources of [[ordinary, character], [character, ordinary],
    [{ ...ordinary, role: 'first_frame' as const }, character]]) {
    const prepared = modelArkInputs('@picture and @hero', sources, true)
    assert.equal(prepared.references.length, 1)
    assert.equal(prepared.references[0]?.characterVersionId, 'hero-version')
    assert.equal(prepared.references[0]?.role, 'reference_image')
    assert.match(prepared.prompt, /image 1 and image 1$/)
  }
  const separate = modelArkInputs('', [ordinary,
    { ...character, assetId: 'different' }], true)
  assert.equal(separate.references[0]?.characterVersionId, undefined, 'Identity cannot migrate to another asset')
  assert.equal(separate.references[1]?.characterVersionId, 'hero-version')
  const image = modelArkInputs('', [ordinary, character], false)
  assert.deepEqual(image.references.map(item => item.characterVersionId), [undefined, 'hero-version'], 'Image inputs are not collapsed')
})

test('deduplication rejects conflicting character identities instead of silently selecting one', () => {
  const first = { ...reference('one', 'shared'), characterVersionId: 'version-one' }
  const second = { ...reference('two', 'shared'), characterVersionId: 'version-two' }
  assert.throws(() => modelArkInputs('', [first, second], true), (error: any) => {
    assert.equal(error.statusCode, 400)
    assert.equal(error.data.code, 'ambiguous_character_reference')
    return true
  })
  const exact = modelArkInputs('', [{ ...first, role: 'first_frame' }, { ...second, role: 'last_frame' }], true)
  assert.deepEqual(exact.references.map(item => [item.role, item.characterVersionId]), [
    ['first_frame', 'version-one'], ['last_frame', 'version-two'],
  ], 'Separate exact frame roles preserve both explicit identities')
})

test('durable boards retain sound off, accept supported mixing, and reject unsupported models and malformed sound', () => {
  const board = (modelId: string, sound?: unknown) => ({ title: 'Model controls', clientMutationId: 'test',
    nodes: [{ id: 'generator', type: 'generator', x: 0, y: 0, draft: { ...draft, modelId, ...(sound !== undefined ? { sound } : {}) } },
      { id: 'start', type: 'reference', x: 0, y: 0, assetId: 'opening', name: 'Start' },
      { id: 'reference', type: 'reference', x: 0, y: 0, assetId: 'landscape', name: 'Landscape' }],
    edges: [{ id: 'frame', from: 'start', to: 'generator', slot: 'start' }, { id: 'ref', from: 'reference', to: 'generator' }],
    viewport: { x: 0, y: 0, scale: 1 } })
  const saved = parseProjectCreate(board('seedance-2-5', false))
  assert.equal(saved.nodes[0]?.type === 'generator' && saved.nodes[0].draft.sound, false)
  assert.doesNotThrow(() => parseProjectCreate(board('seedance-2-0')))
  assert.throws(() => parseProjectCreate(board('minimax-h3')), { statusCode: 400 })
  assert.throws(() => parseProjectCreate(board('unknown-model')), { statusCode: 400 })
  assert.throws(() => parseProjectCreate(board('seedance-2-5', 'false')), { statusCode: 400 })
})

test('Voplica never silently drops a sound choice or mixed-frame request', () => {
  // The generic studio default is 480p; H3's verified adapter supports 720p only.
  // Keep this fixture valid so each rejection below exercises its intended control.
  const value: GenerationManifest = { draft: { ...draft, modelId: 'minimax-h3', videoQuality: '720p', durationS: 5 },
    provider: 'voplica', providerModel: VOPLICA_MODELS['minimax-h3'].variant,
    providerWorkflow: VOPLICA_WORKFLOW, references: [], prompt: 'A forest' }
  assert.doesNotThrow(() => voplicaVideoRequest(value, [], 'take'))
  assert.throws(() => voplicaVideoRequest({ ...value, draft: { ...value.draft, videoQuality: '480p' } }, [], 'take'), /unsupported_voplica_parameters/)
  for (const sound of [false, true]) assert.throws(() => voplicaVideoRequest({ ...value, draft: { ...value.draft, sound } }, [], 'take'), /unsupported_voplica_parameters/)
  assert.throws(() => voplicaVideoRequest({ ...value, references: [reference('start', 'one', 'first_frame'), reference('ref', 'two')] }, ['file1', 'file2'], 'take'), /unsupported_voplica_parameters/)
})


test('generated still aliases preserve people, Unicode and distinct takes on the same card', () => {
  const refs = [
    { ...reference('card', 'take-one'), handle: 'міла', generatedStill: true },
    { ...reference('card', 'take-two'), handle: 'міла-take-2', generatedStill: true },
  ]
  const prepared = modelArkInputs('@Міла beside @міла-take-2 says @unconnected. Email hi@example.com.', refs, false)
  assert.match(prepared.prompt, /image 1 beside image 2 says @unconnected/)
  assert.match(prepared.prompt, /hi@example.com/)
  assert.match(prepared.prompt, /Preserve the people, their appearance and clothing/)
  assert.equal(prepared.references.length, 2)
  assert.equal(prepared.references[0]?.assetId, 'take-one')
  assert.equal(modelArkInputs('@Chloé', [{ ...reference('accent', 'photo'), handle: 'chloé' }], false).prompt, 'image 1')
})

test('project saves accept per-take names and reject cross-card or orphan aliases', () => {
  const take = { id: 'result', type: 'take', x: 0, y: 0, takeId: 'take-one', generationId: 'generation', mentionHandles: [{ takeId: 'take-one', handle: 'mila' }] }
  const document = { title: 'Aliases', nodes: [take], edges: [], viewport: { x: 0, y: 0, scale: 1 }, clientMutationId: 'save' }
  assert.deepEqual(parseProjectCreate(document).nodes[0], take)
  assert.throws(() => parseProjectCreate({ ...document, nodes: [{ ...take, mentionHandles: [{ takeId: 'unrelated', handle: 'mila' }] }] }))
  assert.throws(() => parseProjectCreate({ ...document, nodes: [take, { id: 'photo', type: 'reference', x: 0, y: 0, name: 'Mila', handle: 'MILA', assetId: 'asset', assetKind: 'image' }] }))
})


test('final prepared prompts are bounded without truncating user text, including nine stills', () => {
  const sources = Array.from({ length: 9 }, (_, index) => ({ ...reference(`node-${index}`, `asset-${index}`), generatedStill: true }))
  const guidance = stillGuidance(sources, source => `image ${sources.indexOf(source as typeof sources[number]) + 1}`).join('\n')
  assert.equal(guidance.split('\n').length, 1)
  assert.ok(guidance.length < 400)
  for (let index = 1; index <= 9; index++) assert.match(guidance, new RegExp(`image ${index}(?:,| )`))
  const raw = 'x'.repeat(12_000 - guidance.length - 1)
  const exact = { ...manifest([], '', { mode: 'image' }), ...modelArkInputs(raw, sources, false) }
  assert.equal(exact.prompt.length, 12_000)
  assert.ok(exact.prompt.endsWith(raw))
  assert.equal(imageRequest(exact, []).prompt, exact.prompt, 'Allowed text is sent byte-for-byte without slicing')
  const overflow = { ...exact, prompt: `${exact.prompt}x` }
  assert.throws(() => imageRequest(overflow, []), { code: 'prompt_too_long', outcome: 'rejected' })
  assert.throws(() => videoRequest(overflow, []), { code: 'prompt_too_long', outcome: 'rejected' })
  const voplica = { ...exact, providerModel: VOPLICA_MODELS['minimax-h3']!.variant, providerWorkflow: VOPLICA_WORKFLOW,
    draft: { ...draft, modelId: 'minimax-h3', videoQuality: '720p' as const, durationS: 5, sound: undefined } }
  const request = voplicaVideoRequest(voplica, sources.map((_, index) => `file-${index}`), 'bounded-take')
  assert.ok(JSON.stringify(request).includes(raw))
  assert.throws(() => voplicaVideoRequest({ ...voplica, prompt: `${voplica.prompt}x` }, sources.map((_, index) => `file-${index}`), 'bounded-take'), { code: 'prompt_too_long', outcome: 'rejected' })
})
