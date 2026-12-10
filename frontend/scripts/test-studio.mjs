// Execute the actual TS domain/store modules with Nuxt alias resolution.
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import assert from 'node:assert/strict'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('~/'))
      return {
        url: new URL(`../app/${specifier.slice(2)}.ts`, import.meta.url).href,
        shortCircuit: true,
      }
    if (
      specifier.startsWith('.') &&
      context.parentURL?.endsWith('.ts') &&
      !specifier.endsWith('.ts')
    )
      return next(specifier + '.ts', context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (!url.endsWith('.ts')) return next(url, context)
    return {
      format: 'module',
      source: ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      }).outputText,
      shortCircuit: true,
    }
  },
})
const { createPinia, setActivePinia } = await import('pinia')
const { useStudioStore } = await import('../app/stores/studio.ts')
const { defaultDraft, priceCredits, VIDEO_MODELS } = await import(
  '../app/entities/studio/catalog.ts'
)
const { nodeSize, inPort, outPort } = await import('../app/entities/studio/geometry.ts')
setActivePinia(createPinia())
const s = useStudioStore()
s.seed()
const id = s.projects[0].id
const n = s.addGeneratorNode(id, 500, 200, 'video')
assert.equal(n.draft.modelId, 'seedance-2-5')
assert.equal(n.draft.count, 1)
assert.equal(n.draft.videoQuality, '480p')
s.travel(id, 'past')
assert.ok(!s.project(id).nodes.some((v) => v.id === n.id))
s.travel(id, 'future')
assert.ok(s.project(id).nodes.some((v) => v.id === n.id))
assert.equal(priceCredits({ ...n.draft, count: 2, trial: true }), 1440)
const videoTokenTotals = { 'seedance-2-5': 4854, 'seedance-2-5-flash': 3176,
  'seedance-2-0': 3176, 'seedance-2-0-fast': 2542, 'seedance-2-0-mini': 1588 }
for (const model of VIDEO_MODELS)
  assert.equal(priceCredits({ ...n.draft, modelId: model.value, count: 2, videoQuality: '720p' }), videoTokenTotals[model.value])
s.updateDraft(id, n.id, { durationS: 30 })
s.updateDraft(id, n.id, { modelId: 'seedance-2-0-mini' })
assert.equal(s.project(id).nodes.find((v) => v.id === n.id).draft.durationS, 15)
const ref = s.addReferenceNode(id, { url: '/demo/test.png', name: 'Test' }, 0, 0)
assert.ok(s.connect(id, ref.id, n.id, 'end'))
s.updateDraft(id, n.id, { prompt: 'Test' })
const balance = s.credits
const initialTimeout = globalThis.setTimeout
try {
  globalThis.setTimeout = () => 0
  assert.equal(s.generateFromNode(id, n.id).ok, true, 'Seedance supports an approximate end image without a start')
  assert.ok(s.credits < balance)
} finally { globalThis.setTimeout = initialTimeout }
assert.ok(s.connect(id, ref.id, n.id, 'start'))
assert.ok(!s.connect(id, n.id, ref.id))
const enlarged = { ...n, scale: 2 }
assert.equal(outPort(enlarged).x, n.x + nodeSize(n).w * 2)
assert.equal(inPort(enlarged, 'end').y, n.y + 386)
assert.equal(defaultDraft().modelId, 'seedream-5-pro')
for (let i = 0; i < 70; i++) s.addReferenceNode(id, { url: '/x', name: 'x' }, i, 0)
assert.equal(s.history[id].past.length, 60)
console.log(
  'PASS: model prices, trial, duration clamp, undo/redo, frame validation, reference direction, scaled ports, 60-state limit',
)

// Workflow regression: real store, deterministic queued/running/completed and failed runs.
const { zoomAround, resizeScale, intersects, boundsOf } = await import(
  '../app/entities/studio/geometry.ts'
)
const { computed, effectScope, nextTick } = await import('vue')
const { useCanvasSelection } = await import(
  '../app/features/canvas/composables/useCanvasSelection.ts'
)
setActivePinia(createPinia())
const store = useStudioStore()
store.seed()
const projectId = store.projects[0].id
const project = () => store.project(projectId)
const output = project().nodes.find((n) => n.type === 'take')
const initialCount = project().nodes.length
const next = store.continueFrom(projectId, output.id, 'image')
assert.equal(
  store.connectedReferences(projectId, next.id)[0].url,
  store.findTake(output.takeId).take.url,
)
assert.equal(next.draft.prompt, '')
assert.equal(store.continuationSource(projectId, next.id), null, 'An unrun generator has no continuation media')
assert.equal(store.continuationSource(projectId, output.id)?.id, output.id)
store.travel(projectId, 'past')
assert.equal(project().nodes.length, initialCount)
assert.ok(
  !project().edges.some((e) => e.to === next.id),
  'continuation creation and edge undo together',
)
store.travel(projectId, 'future')
const gen = project().nodes.find((n) => n.id === next.id)
const timers = [],
  originalTimeout = globalThis.setTimeout,
  originalRandom = Math.random
try {
  globalThis.setTimeout = (callback) => {
    timers.push(callback)
    return 0
  }
  Math.random = () => 0.5
  const before = store.credits
  assert.ok(store.generateFromNode(projectId, gen.id).ok, 'reference-only generation must work')
  const generation = store.generations[0]
  const cost = generation.priceCredits
  assert.equal(store.credits, before - cost)
  assert.ok(!store.generateFromNode(projectId, gen.id).ok, 'double submit must not charge again')
  assert.equal(store.credits, before - cost)
  assert.ok(generation.takes.every((t) => t.status === 'queued'))
  assert.equal(store.continuationSource(projectId, gen.id), null, 'Queued results are not continuation references')
  for (let i = 0; i < generation.takes.length; i++) timers.shift()()
  assert.ok(generation.takes.every((t) => t.status === 'running'))
  while (timers.length) timers.shift()()
  assert.ok(generation.takes.every((t) => t.status === 'done'))
  const result = project().nodes.find(
    (n) => n.type === 'take' && n.takeId === generation.takes[0].id,
  )
  assert.equal(store.continuationSource(projectId, gen.id)?.id, result.id, 'A generator resolves its completed output')
  const savedStatus = generation.takes[0].status
  generation.takes.forEach(take => { take.status = 'failed' })
  assert.equal(store.continuationSource(projectId, gen.id), null, 'Failed results are not continuation references')
  generation.takes.forEach(take => { take.status = savedStatus })
  assert.match(store.connectionError(projectId, result.id, gen.id), /loop/)
  assert.ok(!store.connect(projectId, result.id, gen.id))
  const video = store.continueFrom(projectId, result.id, 'video')
  const ref2 = store.addReferenceNode(
    projectId,
    { url: '/demo/forest-path.jpg', name: 'Second' },
    0,
    0,
  )
  assert.ok(
    store.connect(projectId, ref2.id, video.id, 'start'),
    'Seedance frames may accompany reference inputs',
  )
  const ids = [result.id, video.id]
  store.groupNodes(projectId, ids)
  assert.equal(
    project().nodes.find((n) => n.id === result.id).groupId,
    project().nodes.find((n) => n.id === video.id).groupId,
  )
  const copied = store.pasteNodes(projectId, store.copyNodes(projectId, ids), { x: 2500, y: 100 })
  assert.equal(copied.length, 2)
  assert.notEqual(copied[0].groupId, project().nodes.find((n) => n.id === result.id).groupId)
  assert.ok(project().edges.some((e) => e.from === copied[0].id && e.to === copied[1].id))
  store.removeNodes(
    projectId,
    copied.map((n) => n.id),
  )
  assert.ok(!project().edges.some((e) => copied.some((n) => n.id === e.from || n.id === e.to)))
  store.travel(projectId, 'past')
  assert.ok(
    copied.every((n) => project().nodes.some((p) => p.id === n.id)),
    'batch delete is one undo step',
  )
  store.groupNodes(
    projectId,
    copied.map((n) => n.id),
    true,
  )
  assert.ok(copied.every((n) => !project().nodes.find((p) => p.id === n.id).groupId))
  const removedTakeId = result.takeId
  store.removeNode(projectId, result.id)
  assert.ok(store.restoreTakeNode(projectId, removedTakeId, { x: 3000, y: 100 }))
  assert.ok(store.findTake(removedTakeId), 'deleting a node keeps its history result')
  const failure = store.addGeneratorNode(projectId, 0, 2000, 'image')
  store.updateDraft(projectId, failure.id, { prompt: 'Refund test', count: 1 })
  const beforeFailure = store.credits
  assert.ok(store.generateFromNode(projectId, failure.id).ok)
  Math.random = () => 0
  while (timers.length) timers.shift()()
  const failed = store.generations[0].takes[0]
  assert.equal(failed.status, 'failed')
  assert.equal(store.credits, beforeFailure, 'failed take refunded exactly once')
  Math.random = () => 0.5
  assert.ok(store.retryTake(failed.id))
  assert.ok(!store.retryTake(failed.id))
  while (timers.length) timers.shift()()
  assert.equal(failed.status, 'done')
} finally {
  globalThis.setTimeout = originalTimeout
  Math.random = originalRandom
}

// Selection must expand groups, toggle additively and survive undo/removal.
const scope = effectScope()
const selection = scope.run(() =>
  useCanvasSelection(computed(project), (n) => ({ x: n.x, y: n.y, ...nodeSize(n) })),
)
const pair = project()
  .nodes.slice(0, 2)
  .map((n) => n.id)
store.groupNodes(projectId, pair)
selection.pick(pair[0])
assert.ok(pair.every((id) => selection.selectedIds.value.has(id)))
selection.pick(pair[1], true)
assert.equal(selection.selectedIds.value.size, 0)
selection.pick(pair[0])
const selectedBeforeRemoval = [...selection.selectedIds.value]
store.removeNodes(projectId, pair)
await nextTick()
assert.deepEqual(
  [...selection.selectedIds.value],
  selectedBeforeRemoval.filter((id) => !pair.includes(id)),
  'selection drops deleted members and retains surviving group members',
)
scope.stop()

for (const scale of [0.25, 0.5, 1, 2]) {
  const camera = { x: -200, y: 140, scale },
    anchor = { x: 230, y: 400 }
  const zoomed = zoomAround(camera, anchor, scale * 1.2)
  assert.ok(Math.abs((anchor.x - camera.x) / scale - (anchor.x - zoomed.x) / zoomed.scale) < 1e-9)
  assert.ok(Math.abs((anchor.y - camera.y) / scale - (anchor.y - zoomed.y) / zoomed.scale) < 1e-9)
}
assert.equal(resizeScale(1, { w: 200, h: 200 }, { x: 100, y: 100 }), 1.5)
assert.equal(resizeScale(1, { w: 200, h: 200 }, { x: -2000, y: -2000 }), 0.75)
const media = { id: 'ref', type: 'reference', url: '/x', name: 'x', x: 0, y: 0, scale: 3 }
assert.equal(outPort(media).y, 36, 'media port height does not grow with the image')
assert.equal(nodeSize(media).h, 208 * 3 + 40, 'caption stays fixed while media grows')
assert.ok(
  intersects({ x: 0, y: 0, w: 100, h: 100 }, { x: 90, y: 90, w: 30, h: 30 }),
  'marquee catches partial intersection',
)
assert.ok(!intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 20, w: 30, h: 30 }))
assert.deepEqual(boundsOf([{ x: 10, y: 20, w: 100, h: 80 }], 10), { x: 0, y: 10, w: 120, h: 100 })
assert.deepEqual(store.pasteNodes(projectId, '{"nodes":[null],"edges":[]}', { x: 0, y: 0 }), [])
console.log(
  'PASS: continuation + atomic undo, reference-only lifecycle, duplicate-submit guard, cycles, frame exclusivity, grouping, clipboard remapping, batch delete, history restore, refund/retry, selection, anchored zoom, media resize, marquee bounds',
)

// Reference tags identify actual inputs, rename atomically, and survive clipboard/undo.
const { referenceHandle, mentionAt, insertMention, replaceMentions } = await import(
  '../app/entities/studio/mentions.ts'
)
setActivePinia(createPinia())
const tags = useStudioStore()
tags.seed()
const tagProject = tags.projects[0].id
const refA = tags.addReferenceNode(
  tagProject,
  { name: 'Quiet Forest.jpg', url: '/demo/forest-path.jpg' },
  0,
  0,
)
const refB = tags.addReferenceNode(
  tagProject,
  { name: 'Quiet Forest.jpg', url: '/demo/forest-path.jpg' },
  0,
  400,
)
assert.equal(referenceHandle(refA), 'quiet-forest')
assert.equal(referenceHandle(refB), 'quiet-forest-2')
const tagGen = tags.addGeneratorNode(tagProject, 500, 0)
assert.ok(
  tags.mentionReference(
    tagProject,
    tagGen.id,
    refA.id,
    'Use @quiet-forest, keep @quiet-forest-2 unchanged.',
  ),
)
assert.equal(tags.connectedReferences(tagProject, tagGen.id)[0].id, refA.id)
tags.travel(tagProject, 'past')
assert.equal(tags.connectedReferences(tagProject, tagGen.id).length, 0)
assert.equal(tags.project(tagProject).nodes.find((n) => n.id === tagGen.id).draft.prompt, '')
tags.travel(tagProject, 'future')
tags.renameNode(tagProject, refA.id, 'Silver Forest')
const renamed = tags.project(tagProject).nodes.find((n) => n.id === refA.id)
assert.equal(renamed.name, 'Silver Forest')
assert.equal(renamed.handle, 'silver-forest')
assert.equal(
  tags.project(tagProject).nodes.find((n) => n.id === tagGen.id).draft.prompt,
  'Use @silver-forest, keep @quiet-forest-2 unchanged.',
)
tags.travel(tagProject, 'past')
assert.equal(tags.project(tagProject).nodes.find((n) => n.id === refA.id).name, 'Quiet Forest.jpg')
assert.ok(
  tags
    .project(tagProject)
    .nodes.find((n) => n.id === tagGen.id)
    .draft.prompt.includes('@quiet-forest,'),
)
tags.travel(tagProject, 'future')
const tagCopies = tags.pasteNodes(tagProject, tags.copyNodes(tagProject, [refA.id, tagGen.id]), {
  x: 1000,
  y: 0,
})
const copiedRef = tagCopies.find((n) => n.type === 'reference')
assert.equal(copiedRef.handle, 'silver-forest-2')
assert.ok(tagCopies.find((n) => n.type === 'generator').draft.prompt.includes('@silver-forest-2,'))
const videoGen = tags.addGeneratorNode(tagProject, 0, 800, 'video')
assert.ok(tags.connect(tagProject, refA.id, videoGen.id, 'start'))
assert.equal(tags.mentionReference(tagProject, videoGen.id, refB.id, 'Use @quiet-forest-2'), true)
assert.equal(videoGen.draft.prompt, 'Use @quiet-forest-2', 'Seedance mentions remain connected alongside frames')
assert.deepEqual(mentionAt('Use @qui', 8), { start: 4, end: 8, query: 'qui' })
assert.equal(mentionAt('mail@test', 9), null)
assert.equal(mentionAt('Use @quiet', 10, 4), null)
assert.deepEqual(insertMention('Use @qui-forest in frame', { start: 4, end: 8 }, 'silver-forest'), {
  text: 'Use @silver-forest in frame',
  caret: 19,
})
assert.equal(replaceMentions('@ліс and @ліс-2', new Map([['ліс', 'ранок']])), '@ранок and @ліс-2')
assert.equal(
  nodeSize({ id: 't', type: 'take', x: 0, y: 0, scale: 2, takeId: 't', generationId: 'g' }, '16:9')
    .h,
  336,
  'result has no status footer',
)
console.log(
  'PASS: unique reference tags, automatic connection + atomic undo, rename propagation, clipboard tags, framed-video guard, caret insertion, Unicode, footer-free result geometry',
)
assert.equal(tags.promptReferenceError(tagProject, tagGen.id, 'Use @silver-forest'), '')
assert.match(
  tags.promptReferenceError(tagProject, tagGen.id, 'Use @quiet-forest-2'),
  /Connect @quiet-forest-2/,
)
assert.match(tags.promptReferenceError(tagProject, tagGen.id, 'Use @missing'), /No reference named/)
const tagBalance = tags.credits
tags.updateDraft(tagProject, tagGen.id, { prompt: 'Use @missing' })
const warningTimer = globalThis.setTimeout
try {
  globalThis.setTimeout = () => 0
  assert.equal(tags.generateFromNode(tagProject, tagGen.id).ok, true)
  assert.ok(tags.credits < tagBalance)
} finally { globalThis.setTimeout = warningTimer }
console.log('PASS: unknown @ warns without blocking literal dialogue or social handles')
assert.deepEqual(
  tags.pasteNodes(
    tagProject,
    JSON.stringify({ nodes: [{ id: 'bad', type: 'reference', url: '/x', x: 0, y: 0 }], edges: [] }),
    { x: 0, y: 0 },
  ),
  [],
)
assert.deepEqual(
  tags.pasteNodes(
    tagProject,
    JSON.stringify({
      nodes: [{ id: 'bad', type: 'generator', draft: { mode: 'image' }, x: 0, y: 0 }],
      edges: [],
    }),
    { x: 0, y: 0 },
  ),
  [],
)

// The minimap uses the same world coordinates as the camera, independent of canvas zoom.
const { fitMinimap, minimapRect, worldToMinimap, minimapToWorld } = await import(
  '../app/entities/studio/minimap.ts'
)
const { viewportBounds, centerViewport } = await import('../app/entities/studio/geometry.ts')
const mapSize = { w: 240, h: 154 }
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`)
for (const scale of [0.25, 0.8, 1, 2]) {
  const camera = { x: -820, y: 330, scale }
  const canvasSize = { w: 1100, h: 700 }
  const visible = viewportBounds(camera, canvasSize)
  const nodes = [
    { x: -3500, y: -1700, w: 800, h: 600 },
    { x: 4200, y: 2900, w: 200, h: 1000 },
  ]
  const projection = fitMinimap(nodes, visible, mapSize)
  for (const rect of [...nodes, visible]) {
    const projected = minimapRect(rect, projection)
    assert.ok(projected.x >= 12 - 1e-7 && projected.y >= 12 - 1e-7)
    assert.ok(projected.x + projected.w <= 228 + 1e-7)
    assert.ok(projected.y + projected.h <= 142 + 1e-7)
    close(projected.w / projected.h, rect.w / rect.h)
    const restored = minimapToWorld(worldToMinimap(rect, projection), projection)
    close(restored.x, rect.x)
    close(restored.y, rect.y)
  }
  const target = { x: 1250, y: -400 }
  const centered = { ...camera, ...centerViewport(camera, canvasSize, target) }
  assert.equal(centered.scale, scale)
  const after = viewportBounds(centered, canvasSize)
  close(after.x + after.w / 2, target.x)
  close(after.y + after.h / 2, target.y)
  // Holding the projection constant during a drag maps pixel deltas linearly at every zoom.
  const from = minimapToWorld({ x: 80, y: 60 }, projection)
  const to = minimapToWorld({ x: 95, y: 50 }, projection)
  close(to.x - from.x, 15 / projection.scale)
  close(to.y - from.y, -10 / projection.scale)
}
for (const viewport of [
  { x: 0, y: 0, w: 0, h: 0 },
  { x: 100000, y: -100000, w: 800, h: 600 },
]) {
  const projection = fitMinimap([], viewport, mapSize)
  assert.ok(Object.values(projection).every(Number.isFinite))
  assert.ok(projection.scale > 0)
  const projected = minimapRect(viewport, projection)
  close(projected.x + projected.w / 2, mapSize.w / 2)
  close(projected.y + projected.h / 2, mapSize.h / 2)
}
console.log(
  'PASS: minimap bounds, aspect ratio, projection roundtrip, empty/distant canvases, zoom-preserving navigation and stable drag deltas',
)

// Characters are local photo-backed identities; approvals and saved sheets must stay in sync.
const { useCharactersStore } = await import('../app/stores/characters.ts')
const { characterStep, characterPhotos } = await import('../app/entities/character/types.ts')
const { photoFileError, MAX_PHOTO_BYTES } = await import('../app/entities/character/sheet.ts')
const characters = useCharactersStore()
const person = characters.create()
const personId = person.id
assert.equal(characterStep(person), 'identity')
assert.equal(characters.approve(personId, 'body'), false)
characters.updateIdentity(personId, { name: 'Avery' })
assert.equal(person.handle, 'avery')
const secondPerson = characters.create()
characters.updateIdentity(secondPerson.id, { name: 'Avery' })
assert.equal(secondPerson.handle, 'avery-2')
characters.updateIdentity(secondPerson.id, { name: 'Avery Work' })
assert.equal(
  secondPerson.handle,
  'avery-work',
  'An automatic collision suffix keeps following the name',
)
const longName = 'a'.repeat(48)
const longPerson = characters.create()
characters.updateIdentity(longPerson.id, { name: longName })
const longDuplicate = characters.create()
characters.updateIdentity(longDuplicate.id, { name: longName })
assert.equal(longDuplicate.handle.length, 48)
assert.equal(characters.identityError(longDuplicate.id), '')
characters.updateIdentity(secondPerson.id, { handle: '@avery' })
assert.match(characters.identityError(secondPerson.id), /already in use/)
characters.updateIdentity(secondPerson.id, { handle: 'авері' })
assert.equal(characters.identityError(secondPerson.id), '')
assert.equal(characters.approve(personId, 'face'), false)
const photo = { id: 'front', url: '/demo/forest-path.jpg', name: 'QA fixture.jpg' }
characters.setPhoto(personId, 'face', 'front', photo)
assert.equal(characters.approve(personId, 'face'), true)
assert.equal(characterStep(person), 'body')
characters.setPhoto(personId, 'body', 'front', photo)
assert.equal(characters.approve(personId, 'body'), true)
assert.equal(characterStep(person), 'sheet')
assert.match(characters.save(personId), /build the reference sheet/)
assert.equal(characters.setSheet(personId, '/qa-sheet.jpg', person.revision), true)
assert.equal(characters.save(personId), '')
assert.equal(characters.saved.length, 1)
const oldRevision = person.revision
characters.setPhoto(personId, 'face', 'left', { ...photo, id: 'left' })
assert.equal(person.face.approved, false)
assert.equal(person.body.approved, false)
assert.equal(person.sheetUrl, null)
assert.equal(characters.saved.length, 1, 'Editing keeps the last published character available to prompts')
assert.equal(characters.saved[0].sheetUrl, '/qa-sheet.jpg')
assert.equal(person.savedAt, null, 'The draft still requires an explicit save')
assert.equal(characters.setSheet(personId, '/stale-sheet.jpg', oldRevision), false)
assert.equal(characters.approve(personId, 'body'), false)
characters.approve(personId, 'face')
characters.approve(personId, 'body')
characters.updateNotes(personId, 'body', 'Keep natural proportions')
assert.equal(person.face.approved, true)
assert.equal(person.body.approved, false)
characters.approve(personId, 'body')
characters.setSheet(personId, '/qa-sheet-current.jpg', person.revision)
characters.save(personId)
assert.equal(characterPhotos(person, 'face').length, 2)
characters.updateIdentity(personId, { handle: 'avery-new' })
assert.equal(person.savedAt, null)
assert.equal(person.sheetUrl, '/qa-sheet-current.jpg')
assert.equal(characters.save(personId), '')
assert.equal(photoFileError({ type: 'image/jpeg', size: 4000 }), '')
assert.match(photoFileError({ type: 'image/svg+xml', size: 100 }), /JPG/)
assert.match(photoFileError({ type: 'image/jpeg', size: MAX_PHOTO_BYTES + 1 }), /12 MB/)

// Insertion is atomic, collision-safe, reusable, model-aware, and isolated from provider credits.
const actorProject = tags.createProject('Character mention QA')
const actorGen = actorProject.nodes[0]
const actorId = actorProject.id
const asset = {
  id: `character:${personId}`,
  kind: 'character',
  name: person.name,
  handle: person.handle,
  url: person.sheetUrl,
}
tags.addReferenceNode(actorId, { url: '/fixture.jpg', name: person.handle }, -300, 100)
const option = tags.assetMentionOption(actorId, actorGen.id, asset)
assert.equal(option.handle, 'avery-new-2')
const beforeInsert = JSON.stringify({ nodes: actorProject.nodes, edges: actorProject.edges })
const beforeCredits = tags.credits
const result = tags.mentionAsset(actorId, actorGen.id, asset, 'Scene with @ by the sea', {
  start: 11,
  end: 12,
})
assert.equal(result.ok, true)
assert.equal(actorGen.draft.prompt, 'Scene with @avery-new-2 by the sea')
assert.equal(tags.promptReferenceError(actorId, actorGen.id, actorGen.draft.prompt), '')
assert.equal(tags.credits, beforeCredits)
assert.equal(
  actorProject.nodes.filter((n) => n.type === 'reference' && n.assetId === asset.id).length,
  1,
)
tags.mentionAsset(actorId, actorGen.id, asset, '@', { start: 0, end: 1 })
assert.equal(actorProject.nodes.filter((n) => n.assetId === asset.id).length, 1)
assert.equal(actorProject.edges.filter((e) => e.to === actorGen.id).length, 1)
tags.travel(actorId, 'past')
tags.travel(actorId, 'past')
assert.equal(JSON.stringify({ nodes: actorProject.nodes, edges: actorProject.edges }), beforeInsert)
tags.travel(actorId, 'future')
const attached = actorProject.nodes.find((n) => n.type === 'reference' && n.assetId === asset.id)
assert.ok(attached)
const copiedCharacter = tags.copyNodes(actorId, [attached.id, actorGen.id])
const pastedCharacter = tags.pasteNodes(actorId, copiedCharacter, { x: 1500, y: 100 })
const pastedReference = pastedCharacter.find((n) => n.type === 'reference')
const pastedGenerator = pastedCharacter.find((n) => n.type === 'generator')
assert.equal(pastedReference.assetId, asset.id)
assert.equal(pastedReference.id, attached.id, 'pasting reuses the durable character card')
assert.equal(pastedReference.handle, attached.handle)
assert.equal(
  tags.promptReferenceError(actorId, pastedGenerator.id, pastedGenerator.draft.prompt),
  '',
)
const characterVideoGen = tags.addGeneratorNode(actorId, 2000, 100, 'video')
tags.updateDraft(actorId, characterVideoGen.id, { modelId: 'minimax-h3' })
assert.equal(tags.connect(actorId, attached.id, characterVideoGen.id, 'start'), false, 'character cards are references, never exact frames')
const actorFrame = tags.addReferenceNode(actorId, { url: '/frame.jpg', name: 'Frame' }, 1800, 500)
tags.connect(actorId, actorFrame.id, characterVideoGen.id, 'start')
const blockedBefore = JSON.stringify(actorProject)
const blocked = tags.mentionAsset(actorId, characterVideoGen.id, { ...asset, id: 'another-character-sheet' }, '@', { start: 0, end: 1 })
assert.equal(blocked.ok, false)
assert.equal(JSON.stringify(actorProject), blockedBefore)
const snapshotPerson = JSON.parse(JSON.stringify(person))
characters.remove(personId)
assert.equal(characters.find(personId), undefined)
assert.equal(
  tags.promptReferenceError(actorId, pastedGenerator.id, pastedGenerator.draft.prompt),
  '',
)
characters.restore(snapshotPerson)
assert.ok(characters.find(personId)?.savedAt)
console.log(
  'PASS: character approval dependencies, stale-sheet rejection, handles, photo validation, library insertion + atomic undo, deduplication, clipboard, frame guard and deletion isolation',
)

// Every placement path shares durable assets; independent identities remain separate.
const pickProject = tags.createProject('Reference selection')
const pickId = pickProject.id
const firstGen = pickProject.nodes[0]
const secondGen = tags.addGeneratorNode(pickId, 900, 0)
const firstActor = { ...asset, id: 'actor-a', characterVersionId: 'version-a', name: 'Alex', handle: 'alex' }
const otherActor = { ...firstActor, id: 'actor-b', characterVersionId: 'version-b' }
const select = (gen, picked) => tags.mentionAsset(pickId, gen.id, picked, '@', { start: 0, end: 1 })
const firstPick = select(firstGen, firstActor)
assert.equal(select(secondGen, firstActor).nodeId, firstPick.nodeId)
assert.equal(select(firstGen, firstActor).nodeId, firstPick.nodeId)
const otherPick = select(firstGen, otherActor)
assert.notEqual(firstPick.nodeId, otherPick.nodeId, 'same label does not merge identities')
assert.notEqual(tags.assetMentionOption(pickId, firstGen.id, firstActor).handle, tags.assetMentionOption(pickId, firstGen.id, otherActor).handle)
const image = { id: 'upload-a', name: 'Alex', url: '/uploaded.jpg' }
const placed = tags.placeReference(pickId, image, -300, 0, firstGen.id)
assert.equal(tags.placeReference(pickId, image, -300, 0, firstGen.id).id, placed.id)
assert.equal(select(secondGen, { ...image, kind: 'image', handle: 'alex' }).nodeId, placed.id, 'upload, library and @ share identity')
const manual = tags.placeReference(pickId, image, 850, 0)
assert.equal(manual.id, placed.id, 'explicit board placement reuses the existing asset card')
assert.equal(tags.placeReference(pickId, image, 0, 0, secondGen.id).id, placed.id, 'already connected copy wins over a nearer manual copy')
const thirdGen = tags.addGeneratorNode(pickId, 1000, 0)
assert.equal(tags.placeReference(pickId, image, 0, 0, thirdGen.id).id, manual.id, 'all placements reuse the same card')
assert.deepEqual(tags.connectedReferences(pickId, firstGen.id).map((n) => n.id), [firstPick.nodeId, otherPick.nodeId, placed.id])
const edge = pickProject.edges.find((e) => e.from === firstPick.nodeId && e.to === firstGen.id)
tags.updateDraft(pickId, firstGen.id, { prompt: 'Use @alex, then @alex-2' })
tags.disconnect(pickId, edge.id)
assert.equal(firstGen.draft.prompt, 'Use @alex, then @alex-2', 'disconnect never destroys written prompt text')
assert.match(tags.promptReferenceError(pickId, firstGen.id, firstGen.draft.prompt), /Connect @alex/)
assert.ok(tags.connectedReferences(pickId, secondGen.id).some((n) => n.id === firstPick.nodeId), 'other generator keeps its wire')
tags.connect(pickId, firstPick.nodeId, firstGen.id)
assert.equal(tags.promptReferenceError(pickId, firstGen.id, firstGen.draft.prompt), '')
assert.deepEqual(tags.connectedReferences(pickId, firstGen.id).map((n) => n.id), [otherPick.nodeId, placed.id, firstPick.nodeId], 're-added inputs follow edge order')
const versionPick = select(secondGen, { ...firstActor, characterVersionId: 'new-version' })
assert.notEqual(versionPick.nodeId, firstPick.nodeId, 'immutable published versions are not silently repinned')
const plainSheet = tags.placeReference(pickId, { id: firstActor.id, name: 'Sheet', url: firstActor.url }, 0, 0, thirdGen.id)
assert.notEqual(plainSheet.id, firstPick.nodeId, 'a library image cannot reuse a character-version card')
const legacy = tags.addReferenceNode(pickId, { id: 'image:legacy', name: 'Old image', url: '/old.jpg' }, 0, 0)
assert.equal(tags.assetMentionOption(pickId, thirdGen.id, { id: 'legacy', kind: 'image', name: 'Old image', handle: 'old', url: '/old.jpg' }).nodeId, legacy.id, 'legacy demo mention identities remain reusable')
const beforeClearEdges = JSON.stringify(pickProject.edges)
tags.updateDraft(pickId, firstGen.id, { prompt: '' })
assert.equal(JSON.stringify(pickProject.edges), beforeClearEdges, 'clear only changes text, not connected inputs')
tags.travel(pickId, 'past')
assert.equal(pickProject.nodes.find((n) => n.id === firstGen.id).draft.prompt, 'Use @alex, then @alex-2')
const framed = tags.addGeneratorNode(pickId, 2000, 0, 'video')
tags.updateDraft(pickId, framed.id, { modelId: 'minimax-h3' })
tags.connect(pickId, placed.id, framed.id, 'start')
const fallback = tags.placeReference(pickId, { id: 'late-upload', name: 'Late upload', url: '/late.jpg' }, 1500, 0, framed.id)
assert.ok(pickProject.nodes.some((n) => n.id === fallback.id), 'a late upload stays on the board when connection is refused')
assert.ok(!pickProject.edges.some((e) => e.from === fallback.id))
tags.travel(pickId, 'past')
assert.ok(!pickProject.nodes.some((n) => n.id === fallback.id), 'fallback placement is one undo step')
console.log('PASS: repeated character selection, distinct identities, upload/library/@ reuse, deliberate copies, nearest reuse, removal/re-add, ordering, pinned version isolation')
// Re-selecting a frame must keep its existing card, even beside a nearer manual copy.
const frameProject = tags.createProject('Repeated frame selection')
const frameGen = tags.addGeneratorNode(frameProject.id, 1000, 0, 'video')
for (const slot of ['start', 'end']) {
  const item = { id: `frame-${slot}`, name: `${slot} image`, url: `/${slot}.jpg` }
  const wired = tags.placeReference(frameProject.id, item, -2000, 0, frameGen.id, slot)
  tags.placeReference(frameProject.id, item, 990, 0)
  const before = JSON.stringify({ nodes: frameProject.nodes, edges: frameProject.edges, history: tags.history[frameProject.id] })
  assert.equal(tags.placeReference(frameProject.id, item, 0, 0, frameGen.id, slot).id, wired.id)
  assert.equal(tags.placeReference(frameProject.id, item, 0, 0, frameGen.id, slot).id, wired.id)
  assert.equal(JSON.stringify({ nodes: frameProject.nodes, edges: frameProject.edges, history: tags.history[frameProject.id] }), before, `${slot} re-selection is a no-op`)
}
console.log('PASS: repeated start/end frame selection preserves the connected card and undo history')

// Timers from a retired demo must never complete or refund into the next workspace.
const { useWorkspaceStore: useDemoWorkspaceStore } = await import('../app/stores/workspace.ts')
const demoTimeout = globalThis.setTimeout, demoClearTimeout = globalThis.clearTimeout, demoRandom = Math.random
let demoTimerId = 0
const demoTimers = new Map()
try {
  globalThis.setTimeout = (callback) => { demoTimers.set(++demoTimerId, callback); return demoTimerId }
  globalThis.clearTimeout = (timer) => { demoTimers.delete(timer) }
  Math.random = () => 0
  for (const transition of ['queued-reset', 'running-reset', 'hydrate-live', 'dispose']) {
    setActivePinia(createPinia())
    const workspace = useDemoWorkspaceStore(), demo = useStudioStore()
    const canvas = demo.createProject('Retired mock job'), generator = canvas.nodes[0]
    demo.updateDraft(canvas.id, generator.id, { prompt: 'A quiet scene', count: 1 })
    assert.ok(demo.generateFromNode(canvas.id, generator.id).ok)
    const take = demo.generations[0].takes[0]
    if (transition === 'running-reset') {
      const [timer, callback] = demoTimers.entries().next().value
      demoTimers.delete(timer); callback()
      assert.equal(take.status, 'running')
    }
    const retiredCallbacks = [...demoTimers.values()], retiredStatus = take.status
    if (transition === 'hydrate-live') { workspace.live = true; demo.hydrateLive([], []) }
    else if (transition === 'dispose') demo.$dispose()
    else demo.resetPrivate()
    const currentCredits = demo.credits
    assert.equal(demoTimers.size, 0, `${transition}: scheduled mock work is cancelled`)
    retiredCallbacks.forEach((callback) => callback())
    assert.equal(demoTimers.size, 0, `${transition}: an already-queued callback cannot schedule more work`)
    assert.equal(take.status, retiredStatus, `${transition}: retired result remains untouched`)
    assert.equal(demo.credits, currentCredits, `${transition}: retired failure cannot refund current tokens`)
    demo.resetDemoTokens()
    assert.equal(demo.credits, workspace.live ? currentCredits : 10_000)
    demo.$dispose()
  }
  setActivePinia(createPinia())
  const demo = useStudioStore(), workspace = useDemoWorkspaceStore()
  const canvas = demo.createProject('Try images and video')
  demo.updateDraft(canvas.id, canvas.nodes[0].id, { prompt: 'An image', count: 1 })
  assert.ok(demo.generateFromNode(canvas.id, canvas.nodes[0].id).ok)
  const video = demo.addGeneratorNode(canvas.id, 800, 0, 'video')
  demo.updateDraft(canvas.id, video.id, { prompt: 'A video', count: 1 })
  assert.ok(demo.generateFromNode(canvas.id, video.id).ok, 'starting demo tokens cover both image and video')
  demo.resetDemoTokens()
  assert.equal(demo.credits, 10_000)
  workspace.live = true
  demo.hydrateLive([], [])
  demo.resetDemoTokens()
  assert.equal(demo.credits, 0, 'demo refill cannot grant live tokens')
  demo.$dispose()
} finally {
  globalThis.setTimeout = demoTimeout
  globalThis.clearTimeout = demoClearTimeout
  Math.random = demoRandom
}
console.log('PASS: mock timer cancellation, stale callback isolation, demo image/video funding and live refill exclusion')
// All distinct frame assets occupy omni-reference slots. Reuse and replacement
// work at capacity; a refused upload is still recoverable on the canvas.
const capacity = tags.createProject('Mixed reference capacity')
const capacityGen = tags.addGeneratorNode(capacity.id, 1000, 0, 'video')
tags.updateDraft(capacity.id, capacityGen.id, { modelId: 'seedance-2-0', sound: false })
const capacityRefs = Array.from({ length: 10 }, (_, index) => tags.addReferenceNode(capacity.id,
  { id: `capacity-${index}`, name: `Image ${index}`, url: `/capacity-${index}.png` }, 0, index * 100))
assert.ok(tags.connect(capacity.id, capacityRefs[0].id, capacityGen.id, 'start'))
assert.ok(tags.connect(capacity.id, capacityRefs[1].id, capacityGen.id, 'end'))
for (let index = 2; index < 9; index++) assert.ok(tags.connect(capacity.id, capacityRefs[index].id, capacityGen.id))
assert.equal(tags.generatorInputState(capacity.id, capacityGen.id).count, 9)
assert.match(tags.connectionError(capacity.id, capacityRefs[9].id, capacityGen.id), /up to 9 references/)
assert.equal(tags.connect(capacity.id, capacityRefs[9].id, capacityGen.id), false)
assert.ok(tags.connect(capacity.id, capacityRefs[9].id, capacityGen.id, 'end'), 'Replacing a frame reuses its slot')
assert.ok(tags.connect(capacity.id, capacityRefs[0].id, capacityGen.id, 'end'), 'Same image as both frames occupies one slot in mixed mode')
assert.equal(tags.generatorInputState(capacity.id, capacityGen.id).count, 8)
assert.ok(tags.connect(capacity.id, capacityRefs[1].id, capacityGen.id))
const alias = tags.addReferenceNode(capacity.id, { id: 'capacity-2', name: 'Same image', url: '/capacity-2.png' }, 300, 0)
assert.equal(alias.id, capacityRefs[2].id, 'same media reuses one card')
assert.equal(tags.connect(capacity.id, alias.id, capacityGen.id), false, 'same connection does not create a second wire')
assert.equal(tags.generatorInputState(capacity.id, capacityGen.id).count, 9)
assert.equal(tags.promptReferenceError(capacity.id, capacityGen.id, `Use @${capacityRefs[0].handle}`), '', 'Frame handles remain usable in the prompt')
const late = tags.placeReference(capacity.id, { id: 'capacity-late', name: 'Late image', url: '/late.png' }, 500, 0, capacityGen.id)
assert.ok(capacity.nodes.some(node => node.id === late.id))
assert.ok(!capacity.edges.some(edge => edge.from === late.id), 'A full generator never loses an uploaded image')
const preserved = JSON.stringify(capacity.edges)
tags.updateDraft(capacity.id, capacityGen.id, { modelId: 'minimax-h3' })
assert.equal(JSON.stringify(capacity.edges), preserved, 'Changing provider preserves incompatible inputs for correction')
assert.match(tags.connectionError(capacity.id, capacityRefs[9].id, capacityGen.id), /Use references or start\/end frames/)
console.log('PASS: mixed frame capacity, same-image deduplication, replacement, frame mentions, full-upload recovery and provider restrictions')
await import('./test-studio-prompt.mjs')


// Multiple generations share one durable result card; edges keep their exact take.
setActivePinia(createPinia())
const groupedStore = useStudioStore()
groupedStore.seed()
const groupedProjectId = groupedStore.projects[0].id
const groupedProject = () => groupedStore.project(groupedProjectId)
const groupedGenerator = groupedStore.addGeneratorNode(groupedProjectId, 4000, 0, 'image')
groupedStore.updateDraft(groupedProjectId, groupedGenerator.id, { prompt: 'Group these takes', count: 2 })
const groupedCharacter = { id: 'character:grouped-test', kind: 'character', name: 'Character', handle: 'hero', url: '/hero.png' }
assert.equal(groupedStore.mentionAsset(groupedProjectId, groupedGenerator.id, groupedCharacter, '', { start: 0, end: 0 }).ok, true)
const groupTimers = [], groupTimeout = globalThis.setTimeout
try {
  globalThis.setTimeout = (callback) => { groupTimers.push(callback); return 0 }
  assert.equal(groupedStore.generateFromNode(groupedProjectId, groupedGenerator.id).ok, true)
  const firstRun = groupedStore.generations[0]
  assert.deepEqual(firstRun.characterReferences, [groupedCharacter.id], 'Generation pins the character independently of later canvas edits')
  for (const take of firstRun.takes) { take.status = 'done'; take.url = `/test/${take.id}.png` }
  const resultCard = groupedProject().nodes.find(node => node.type === 'take' && node.generationId === firstRun.id)
  assert.equal(resultCard.takes.length, 2)
  const chosen = resultCard.takeId
  const continued = groupedStore.continueFrom(groupedProjectId, resultCard.id, 'video')
  const pinned = groupedProject().edges.find(edge => edge.from === resultCard.id && edge.to === continued.id)
  assert.equal(pinned.takeId, chosen)
  delete pinned.takeId // Legacy persisted edges predate explicit take pins.
  assert.equal(groupedStore.connect(groupedProjectId, resultCard.id, continued.id), false, 'Legacy connection remains a no-op')
  assert.equal(groupedStore.connectedReferences(groupedProjectId, continued.id).length, 1)
  const legacyTarget = groupedStore.addGeneratorNode(groupedProjectId, 5000, 1000, 'video')
  assert.equal(groupedStore.connect(groupedProjectId, resultCard.id, legacyTarget.id), true)
  const legacyHistory = groupedStore.history[groupedProjectId].past.length
  assert.equal(groupedStore.reconnect(groupedProjectId, pinned.id, legacyTarget.id), 'This input is already connected.')
  assert.equal(groupedStore.history[groupedProjectId].past.length, legacyHistory, 'Legacy reconnect detects the same explicit take without changing undo')
  groupedStore.removeNode(groupedProjectId, legacyTarget.id)
  assert.equal(groupedStore.stepTake(groupedProjectId, resultCard.id, 1), true)
  assert.notEqual(resultCard.takeId, chosen)
  assert.equal(groupedStore.connectedReferences(groupedProjectId, continued.id)[0].url, `/test/${chosen}.png`)
  assert.equal(groupedStore.connect(groupedProjectId, resultCard.id, continued.id), true, 'Two takes from one card can be references')
  assert.equal(groupedStore.connectedReferences(groupedProjectId, continued.id).length, 2)
  const other = groupedStore.addGeneratorNode(groupedProjectId, 4000, 1000, 'video')
  const historyBefore = groupedStore.history[groupedProjectId].past.length
  assert.equal(groupedStore.reconnect(groupedProjectId, pinned.id, other.id, 'start'), null)
  assert.equal(groupedStore.history[groupedProjectId].past.length, historyBefore + 1)
  assert.equal(pinned.takeId, chosen)
  assert.equal(groupedStore.sourceMedia(groupedProjectId, pinned.from, pinned.takeId).url, `/test/${chosen}.png`)
  const noOpHistory = groupedStore.history[groupedProjectId].past.length
  assert.equal(groupedStore.reconnect(groupedProjectId, pinned.id, other.id, 'start'), null)
  assert.equal(groupedStore.history[groupedProjectId].past.length, noOpHistory)
  assert.match(groupedStore.reconnect(groupedProjectId, pinned.id, groupedGenerator.id, 'start'), /Frame|loop/)
  assert.equal(groupedStore.history[groupedProjectId].past.length, noOpHistory, 'Invalid move leaves edge and undo untouched')
  groupedStore.travel(groupedProjectId, 'past')
  assert.equal(groupedProject().edges.find(edge => edge.id === pinned.id).to, continued.id)
  groupedStore.travel(groupedProjectId, 'future')
  assert.equal(groupedStore.generateFromNode(groupedProjectId, groupedGenerator.id).ok, true)
  const groupedResult = groupedProject().nodes.find(node => node.id === resultCard.id)
  assert.equal(groupedResult.takes.length, 4)
  const visibleQueuedTake = groupedResult.takeId
  assert.equal(groupedStore.findTake(visibleQueuedTake).take.status, 'queued')
  const usableResult = groupedStore.continuationSource(groupedProjectId, groupedGenerator.id)
  assert.equal(usableResult.takeId, firstRun.takes.at(-1).id, 'Generator continuation finds the latest completed take behind a queued selected take')
  assert.equal(groupedResult.takeId, visibleQueuedTake, 'Resolving continuation does not change the visible take')
  const continuedWhileQueued = groupedStore.continueFrom(groupedProjectId, usableResult.id, 'image', undefined, usableResult.takeId)
  assert.equal(groupedProject().edges.find(edge => edge.to === continuedWhileQueued.id).takeId, usableResult.takeId)
  assert.equal(groupedProject().nodes.filter(node => node.type === 'take' && groupedProject().edges.some(edge => edge.from === groupedGenerator.id && edge.to === node.id)).length, 1)
  assert.equal(groupedProject().edges.find(edge => edge.id === pinned.id).takeId, chosen)
  const saved = JSON.parse(JSON.stringify(groupedProject()))
  assert.deepEqual(saved.nodes.find(node => node.id === resultCard.id).takes, groupedResult.takes)
  assert.equal(saved.edges.find(edge => edge.id === pinned.id).takeId, chosen)
  const copy = groupedStore.pasteNodes(groupedProjectId, groupedStore.copyNodes(groupedProjectId, [groupedResult.id, other.id]), { x: 6000, y: 0 })
  assert.equal(copy.find(node => node.type === 'take').takes.length, 4)
  const characterNode = groupedProject().nodes.find(node => node.type === 'reference' && node.assetId === groupedCharacter.id)
  groupedStore.removeNode(groupedProjectId, characterNode.id)
  assert.deepEqual(firstRun.characterReferences, [groupedCharacter.id], 'Removing a reference cannot rewrite the generation character history')
  assert.equal(groupedProject().edges.find(edge => copy.some(node => node.id === edge.from) && copy.some(node => node.id === edge.to)).takeId, chosen)
} finally { globalThis.setTimeout = groupTimeout }
console.log('PASS: grouped runs, pinned take references, multiple takes per input, atomic reconnect/no-op/refusal/undo, save and clipboard membership')

// Hidden members of one result card are independent inputs, even when another
// take is displayed. Capacity and frame guidance must follow the pinned edges.
setActivePinia(createPinia())
const pinnedStore = useStudioStore()
const pinnedProject = pinnedStore.createProject('Pinned mixed frame capacity')
const pinnedGenerator = pinnedStore.addGeneratorNode(pinnedProject.id, 500, 0, 'video')
pinnedStore.updateDraft(pinnedProject.id, pinnedGenerator.id, { modelId: 'seedance-2-0' })
const pinnedTakes = Array.from({ length: 10 }, (_, index) => ({ id: `pinned-take-${index}`, generationId: 'pinned-generation',
  assetId: `pinned-asset-${index}`, status: 'done', url: `/pinned-${index}.png`, posterUrl: null, favorite: false }))
pinnedStore.generations.push({ id: 'pinned-generation', projectId: pinnedProject.id, createdAt: 1,
  draft: defaultDraft(), priceCredits: 0, takes: pinnedTakes })
const pinnedCard = { id: 'pinned-card', type: 'take', x: 0, y: 0, takeId: pinnedTakes[9].id, generationId: 'pinned-generation',
  takes: pinnedTakes.map(take => ({ takeId: take.id, generationId: take.generationId })) }
pinnedProject.nodes.push(pinnedCard)
assert.ok(pinnedStore.connect(pinnedProject.id, pinnedCard.id, pinnedGenerator.id, 'start', true, pinnedTakes[0].id))
for (let index = 1; index < 9; index++)
  assert.ok(pinnedStore.connect(pinnedProject.id, pinnedCard.id, pinnedGenerator.id, undefined, true, pinnedTakes[index].id))
assert.deepEqual(pinnedStore.generatorInputState(pinnedProject.id, pinnedGenerator.id).inputs.map(input => input.key),
  pinnedTakes.slice(0, 9).map(take => `${take.assetId}:image`))
assert.match(pinnedStore.connectionError(pinnedProject.id, pinnedCard.id, pinnedGenerator.id, undefined, pinnedTakes[9].id), /up to 9 references/)
assert.equal(pinnedStore.connect(pinnedProject.id, pinnedCard.id, pinnedGenerator.id, undefined, true, pinnedTakes[9].id), false)
pinnedStore.showTake(pinnedProject.id, pinnedCard.id, pinnedTakes[5].id)
assert.equal(pinnedStore.generatorInputState(pinnedProject.id, pinnedGenerator.id).count, 9, 'Showing another take cannot collapse the connected inputs')
const pinnedEnd = pinnedProject.edges.find(edge => edge.takeId === pinnedTakes[8].id)
assert.equal(pinnedStore.reconnect(pinnedProject.id, pinnedEnd.id, pinnedGenerator.id, 'end'), null)
assert.equal(pinnedEnd.takeId, pinnedTakes[8].id)
assert.equal(pinnedStore.generatorInputState(pinnedProject.id, pinnedGenerator.id).count, 9)
assert.ok(pinnedStore.connect(pinnedProject.id, pinnedCard.id, pinnedGenerator.id, 'end', true, pinnedTakes[0].id))
assert.equal(pinnedStore.generatorInputState(pinnedProject.id, pinnedGenerator.id).count, 8, 'The same pinned asset in both frames uses one omni slot')
assert.ok(pinnedStore.connect(pinnedProject.id, pinnedCard.id, pinnedGenerator.id, undefined, true, pinnedTakes[9].id))
assert.equal(pinnedStore.generatorInputState(pinnedProject.id, pinnedGenerator.id).count, 9)
assert.equal(pinnedStore.connectedReferences(pinnedProject.id, pinnedGenerator.id).find(ref => ref.url === '/pinned-9.png')?.url, '/pinned-9.png')
pinnedStore.$dispose()
console.log('PASS: hidden grouped take identities, frame/reference capacity, reconnect, replacement and stable display-independent counting')

// Changing image models updates admission limits without losing connected inputs.
setActivePinia(createPinia())
const imageModelsStore = useStudioStore()
imageModelsStore.seed()
const imageModelsProject = imageModelsStore.createProject('Image model limits')
const imageModelsGenerator = imageModelsProject.nodes.find(node => node.type === 'generator')
imageModelsStore.updateDraft(imageModelsProject.id, imageModelsGenerator.id, { prompt: 'Keep the prompt', imageQuality: '2k', count: 1 })
const imageRefs = Array.from({ length: 11 }, (_, index) => imageModelsStore.addReferenceNode(imageModelsProject.id,
  { name: `Image ${index}`, url: `/image-${index}.png`, assetId: `image-${index}` }, index * 50, 0))
for (const ref of imageRefs.slice(0, 6)) assert.equal(imageModelsStore.connect(imageModelsProject.id, ref.id, imageModelsGenerator.id), true)
assert.equal(imageModelsStore.connect(imageModelsProject.id, imageRefs[6].id, imageModelsGenerator.id), false)
imageModelsStore.updateDraft(imageModelsProject.id, imageModelsGenerator.id, { modelId: 'seedream-5-flash' })
for (const ref of imageRefs.slice(6, 10)) assert.equal(imageModelsStore.connect(imageModelsProject.id, ref.id, imageModelsGenerator.id), true)
assert.equal(imageModelsStore.connect(imageModelsProject.id, imageRefs[10].id, imageModelsGenerator.id), false)
assert.equal(imageModelsGenerator.draft.prompt, 'Keep the prompt')
assert.equal(imageModelsGenerator.draft.imageQuality, '2k')
assert.equal(imageModelsStore.generationQuote(imageModelsProject.id, imageModelsGenerator.id).totalTokens, 32)
imageModelsStore.updateDraft(imageModelsProject.id, imageModelsGenerator.id, { modelId: 'seedream-5-pro' })
assert.equal(imageModelsStore.connectedReferences(imageModelsProject.id, imageModelsGenerator.id).length, 10)
const imageModelsBalance = imageModelsStore.credits
assert.match(imageModelsStore.generateFromNode(imageModelsProject.id, imageModelsGenerator.id).error, /up to 6 references/)
assert.equal(imageModelsStore.credits, imageModelsBalance)
imageModelsStore.updateDraft(imageModelsProject.id, imageModelsGenerator.id, { modelId: 'seedream-5-5' })
assert.equal(imageModelsStore.generationQuote(imageModelsProject.id, imageModelsGenerator.id).totalTokens, 202)
console.log('PASS: image model switching preserves prompt, quality and references; per-model limits and reference pricing stay accurate')

// Loading old duplicates keeps first input order and rewrites mentions without touching intentionally named cards.
const { mergeDuplicateReferences } = await import('../app/entities/studio/referenceCards.ts')
const oldBoard = { id: 'old', title: 'Old', createdAt: 0, viewport: { x: 0, y: 0, scale: 1 }, nodes: [
  { id: 'a', type: 'reference', assetId: 'a', name: 'Place', handle: 'place', url: '/a', x: 0, y: 0 },
  { id: 'b', type: 'reference', assetId: 'a', name: 'Place', handle: 'place-2', url: '/a?fresh', x: 100, y: 0 },
  { id: 'kept', type: 'reference', assetId: 'a', title: 'Other use', name: 'Other use', handle: 'other', url: '/a', x: 100, y: 0 },
  { id: 'gen', type: 'generator', draft: { ...defaultDraft(), prompt: 'Use @place-2 and @other' }, x: 0, y: 0 },
], edges: [{ id: 'e1', from: 'b', to: 'gen' }, { id: 'e2', from: 'a', to: 'gen' }, { id: 'e3', from: 'kept', to: 'gen' }] }
const merged = mergeDuplicateReferences(oldBoard)
assert.deepEqual(merged.nodes.map(n => n.id), ['a', 'kept', 'gen'])
assert.deepEqual(merged.edges.map(e => e.id), ['e1', 'e3'])
assert.equal(merged.nodes.at(-1).draft.prompt, 'Use @place and @other')
assert.equal(oldBoard.nodes.length, 4, 'hydration reconciliation does not mutate its input')
assert.deepEqual(mergeDuplicateReferences(merged), merged)
const { filmSetupText, applyFilmSetup } = await import('../app/entities/studio/filmSetup.ts')
const film = filmSetupText({ moves: ['push', 'orbit', 'rise', 'track'], lens: 'portrait', color: 'natural', lighting: 'window' }, 9)
assert.match(film, /one continuous shot with no cuts/)
assert.match(film, /0–3s/)
assert.match(film, /6–9s/)
assert.doesNotMatch(film, /tracks alongside/)
assert.equal(filmSetupText({ moves: [], lens: '', color: '', lighting: '' }, 5), '')
const applied = applyFilmSetup('A person walking.', film)
assert.equal(applyFilmSetup(applied, film), applied, 'reapplying does not repeat directions')
assert.equal(applyFilmSetup(applied, 'Lighting: soft.', film), 'A person walking.\n\nLighting: soft.')
console.log('PASS: legacy card deduplication, stable edge ordering, named-card preservation, Film setup timed continuous moves and idempotent apply')

const scenesProject = tags.createProject('Ordered scenes')
const scenesGen = tags.addGeneratorNode(scenesProject.id, 900, 0, 'video')
const sceneItems = [
  { id: 'scene-still', name: 'Beach', url: '/beach.jpg', createdAt: 0 },
  { id: 'scene-clip', name: 'Walking', url: '/walk.mp4', mediaType: 'video', durationS: 5, createdAt: 0 },
]
const sceneBefore = JSON.stringify(scenesProject)
assert.equal(tags.setSceneReferences(scenesProject.id, scenesGen.id, sceneItems), null)
const sceneEdges = scenesProject.edges.filter(edge => edge.scene)
assert.equal(sceneEdges.length, 2)
assert.deepEqual(tags.connectedReferences(scenesProject.id, scenesGen.id).map(item => item.name), ['Beach','Walking'])
const clip = scenesProject.nodes.find(node => node.assetId === 'scene-clip')
assert.match(tags.connectionError(scenesProject.id, clip.id, scenesProject.nodes[0].id), /does not support video/)
assert.match(tags.connectionError(scenesProject.id, clip.id, scenesGen.id, 'start'), /must be images/)
assert.equal(tags.continueFrom(scenesProject.id, clip.id, 'image'), null)
const continuedClip = tags.continueFrom(scenesProject.id, clip.id, 'video')
assert.equal(tags.connectedReferences(scenesProject.id, continuedClip.id)[0].mediaType, 'video')
tags.travel(scenesProject.id, 'past')
tags.travel(scenesProject.id, 'past')
assert.equal(JSON.stringify(scenesProject), sceneBefore, 'scene cards and wires undo in a single step')
assert.equal(tags.setSceneReferences(scenesProject.id, scenesGen.id, sceneItems.slice().reverse()), null)
assert.deepEqual(tags.connectedReferences(scenesProject.id, scenesGen.id).map(item => item.name), ['Walking','Beach'])
assert.equal(tags.setSceneReferences(scenesProject.id, scenesGen.id, []), null)
assert.equal(scenesProject.edges.filter(edge => edge.scene).length, 0)
assert.equal(scenesProject.nodes.filter(node => node.type === 'reference').length, 2, 'clearing scenes keeps reusable source cards')
console.log('PASS: ordered scenes, atomic undo, clear preserves cards, video continuation and image/frame rejection')
const { execFileSync } = await import('node:child_process')
execFileSync(process.execPath, ['scripts/test-hover-video.mjs'], { stdio: 'inherit' })

const completeLook = filmSetupText({ moves: [], lighting: '', color: '', lens: 'natural', genre: 'fashion', era: '1990s', pace: 'calm', camera: 'phone', aperture: '2.8' }, 5)
assert.match(completeLook, /Film: a fashion editorial/)
assert.match(completeLook, /1990s/)
assert.match(completeLook, /calm pace/)
assert.match(completeLook, /Camera: a smartphone camera/)
assert.match(completeLook, /35mm/)
assert.match(completeLook, /f\/2.8/)
console.log('PASS: film genre, period, pace, camera and aperture form readable prompt lines')

const tooLongScenes = [1,2].map(index => ({ id: `long-clip-${index}`, name: 'Long clip', url: '/long.mp4', mediaType: 'video', durationS: 10, createdAt: 0 }))
const beforeLongScene = JSON.stringify(scenesProject)
assert.match(tags.setSceneReferences(scenesProject.id, scenesGen.id, tooLongScenes), /15 seconds/)
assert.equal(JSON.stringify(scenesProject), beforeLongScene, 'overlong clip scenes do not add cards or wires')

{
// Named generated outputs use the original take card, including hidden grouped takes.
setActivePinia(createPinia())
const named = useStudioStore(); named.seed()
const namedProject = named.projects[0]
const resultNodes = namedProject.nodes.filter(node => node.type === 'take')
const result = resultNodes[0], secondResult = resultNodes[1]
result.takes = [{ takeId: result.takeId, generationId: result.generationId }, { takeId: secondResult.takeId, generationId: secondResult.generationId }]
namedProject.nodes = namedProject.nodes.filter(node => node.id !== secondResult.id)
namedProject.edges = namedProject.edges.filter(edge => edge.to !== secondResult.id)
const destination = named.addGeneratorNode(namedProject.id, 1400, 0, 'video')
named.renameNode(namedProject.id, result.id, 'Міла')
const options = named.canvasMentionOptions(namedProject.id, destination.id).filter(option => option.nodeId === result.id)
assert.deepEqual(options.map(option => option.handle), ['міла', 'міла-take-2'])
const cardsBeforeMention = namedProject.nodes.length
assert.ok(named.mentionReference(namedProject.id, destination.id, result.id, 'Follow @Міла', options[0].takeId))
assert.equal(namedProject.nodes.length, cardsBeforeMention, 'Selecting a generated take never creates a second reference card')
assert.equal(named.promptReferenceError(namedProject.id, destination.id, 'Follow @Міла'), '', 'Case-insensitive Unicode names resolve')
assert.ok(named.showTake(namedProject.id, result.id, options[1].takeId))
assert.equal(named.connectedReferences(namedProject.id, destination.id)[0].url, named.findTake(options[0].takeId).take.url, 'Changing the visible take never redirects an inserted mention')
assert.ok(named.mentionReference(namedProject.id, destination.id, result.id, '@міла beside @міла-take-2', options[1].takeId))
assert.equal(namedProject.edges.filter(edge => edge.to === destination.id).length, 2)
assert.equal(named.promptReferenceError(namedProject.id, destination.id, destination.draft.prompt), '')
named.renameNode(namedProject.id, result.id, 'Alex 47')
assert.equal(destination.draft.prompt, '@alex-47 beside @alex-47-take-2')
assert.equal(named.canvasMentionOptions(namedProject.id, destination.id).find(option => option.takeId === options[0].takeId).handle, 'alex-47')
const collision = named.addReferenceNode(namedProject.id, { id: 'other-alex', url: '/other.jpg', name: 'Alex 47' }, 0, 0)
assert.equal(collision.handle, 'alex-47-2')
const copied = named.pasteNodes(namedProject.id, named.copyNodes(namedProject.id, [result.id, destination.id]), { x: 1800, y: 0 })
const copiedGenerator = copied.find(node => node.type === 'generator')
assert.equal(named.promptReferenceError(namedProject.id, copiedGenerator.id, copiedGenerator.draft.prompt), '', 'Clipboard rewrites generated aliases to the copied card')
assert.notEqual(copiedGenerator.draft.prompt, destination.draft.prompt)
const { canvasMentions } = await import('../app/entities/studio/mentions.ts')
const aliasesBeforeReload = canvasMentions(namedProject.nodes)
assert.deepEqual(canvasMentions(JSON.parse(JSON.stringify(namedProject.nodes))), aliasesBeforeReload, 'Saved aliases survive reload')
assert.equal(new Set(aliasesBeforeReload.map(item => item.handle)).size, aliasesBeforeReload.length)
named.renameNode(namedProject.id, result.id, 'Chloé')
assert.equal(named.promptReferenceError(namedProject.id, destination.id, '@Chloé'), '')
const accentCopy = named.pasteNodes(namedProject.id, named.copyNodes(namedProject.id, [result.id, destination.id]), { x: 2200, y: 0 })
assert.ok(accentCopy.length)
assert.equal(named.promptReferenceError(namedProject.id, accentCopy.find(node => node.type === 'generator').id, accentCopy.find(node => node.type === 'generator').draft.prompt), '')
const lateCard = namedProject.nodes.find(node => node.type === 'take' && node.id !== result.id)
lateCard.mentionHandles = undefined
named.showTake(namedProject.id, lateCard.id, options[1].takeId)
named.renameNode(namedProject.id, lateCard.id, 'Current selection')
assert.equal(named.canvasMentionOptions(namedProject.id, destination.id).find(option => option.nodeId === lateCard.id && option.takeId === options[1].takeId).handle, 'current-selection', 'A new name refers to the visible take before any alias was pinned')
const beforeRename = JSON.stringify(namedProject)
named.renameNode(namedProject.id, result.id, 'Mila again')
named.travel(namedProject.id, 'past')
assert.equal(JSON.stringify(named.project(namedProject.id)), beforeRename, 'A rename and every affected prompt undo together')
console.log('PASS: generated take @ aliases, original-card wiring, grouped takes, stable pins, Unicode, collisions, clipboard, save and atomic rename undo')

// Audio-only refusal recovery is a draft edit, never a retry or a charge.
const silentProject = named.createProject('Sound recovery')
const silentGenerator = silentProject.nodes[0]
silentGenerator.draft = { ...defaultDraft(), mode: 'video', modelId: 'seedance-2-5', prompt: 'Original @subject', sound: true, count: 3 }
const originalInput = named.addReferenceNode(silentProject.id, { id: 'frozen-sheet', url: '/sheet.png', name: 'Subject', kind: 'character', characterVersionId: 'published-v1' }, 0, 0)
// addReferenceNode accepts a library asset; assign character identity as the placement flow does.
originalInput.assetKind = 'character'; originalInput.characterVersionId = 'published-v1'
const refusedId = 'sound-refused-take'
named.generations.push({ id: 'sound-refused-generation', projectId: silentProject.id, generatorId: silentGenerator.id, createdAt: 0,
  draft: { ...silentGenerator.draft }, priceCredits: 90,
  referenceInputs: [{ nodeId: originalInput.id, assetId: originalInput.assetId, characterVersionId: 'published-v1', handle: 'subject', scene: true }],
  takes: [{ id: refusedId, generationId: 'sound-refused-generation', status: 'failed', refusal: 'sound', url: null, posterUrl: null, favorite: false }] })
silentGenerator.draft.prompt = 'An unrelated newer edit'
const newInput = named.addReferenceNode(silentProject.id, { id: 'new-picture', url: '/new.png', name: 'Different' }, 0, 300)
named.connect(silentProject.id, newInput.id, silentGenerator.id)
named.renameNode(silentProject.id, originalInput.id, 'Original hero')
const beforeSilent = JSON.stringify(silentProject), beforeTokens = named.credits, beforeJobs = named.generations.length
assert.equal(named.prepareSilentTake(refusedId).ok, true)
assert.equal(silentGenerator.draft.prompt, 'Original @original-hero')
assert.equal(silentGenerator.draft.sound, false); assert.equal(silentGenerator.draft.count, 1)
assert.equal(silentProject.edges.find(edge => edge.to === silentGenerator.id).scene, true)
assert.deepEqual(silentProject.edges.filter(edge => edge.to === silentGenerator.id).map(edge => edge.from), [originalInput.id])
assert.equal(named.credits, beforeTokens); assert.equal(named.generations.length, beforeJobs)
assert.equal(named.findTake(refusedId).take.status, 'failed', 'Frozen paid request remains untouched')
named.travel(silentProject.id, 'past'); assert.equal(JSON.stringify(named.project(silentProject.id)), beforeSilent)
const restoredInput = named.project(silentProject.id).nodes.find(node => node.id === originalInput.id)
restoredInput.characterVersionId = 'published-v2'
const stale = JSON.stringify(named.project(silentProject.id))
assert.equal(named.prepareSilentTake(refusedId).ok, false, 'A changed character version cannot replace the frozen one')
assert.equal(JSON.stringify(named.project(silentProject.id)), stale)
restoredInput.characterVersionId = 'published-v1'
named.project(silentProject.id).nodes = named.project(silentProject.id).nodes.filter(node => node.id !== silentGenerator.id)
assert.equal(named.prepareSilentTake(refusedId).ok, false, 'A removed generator is not silently recreated')
named.findTake(refusedId).take.refusal = 'moderation'
assert.equal(named.prepareSilentTake(refusedId).ok, false, 'General moderation has no sound-only retry')
assert.equal(named.credits, beforeTokens)
console.log('PASS: sound-only recovery restores frozen prompt, inputs and version, one output, Undo, no charge/dispatch, safe refusal after deletion or stale identity')

// A once-valid frozen reference can point downstream after the canvas is rewired.
const cycleProject = named.createProject('Rewired sound recovery')
const generatorB = cycleProject.nodes[0]
generatorB.draft = { ...defaultDraft(), mode: 'video', modelId: 'seedance-2-5', prompt: 'Keep this edit', sound: true }
const generatorA = named.addGeneratorNode(cycleProject.id, 0, 0, 'image')
const resultA = { id: 'cycle-result-a', type: 'take', x: 0, y: 100, takeId: 'cycle-take-a', generationId: 'cycle-job-a' }
const resultB = { id: 'cycle-result-b', type: 'take', x: 400, y: 100, takeId: 'cycle-take-b', generationId: 'cycle-job-b' }
cycleProject.nodes.push(resultA, resultB)
for (const [job, takeId, generatorId, assetId] of [['cycle-job-a', 'cycle-take-a', generatorA.id, 'cycle-asset-a'], ['cycle-job-b', 'cycle-take-b', generatorB.id, 'cycle-asset-b']])
  named.generations.push({ id: job, projectId: cycleProject.id, generatorId, createdAt: 0, draft: defaultDraft(), priceCredits: 0,
    takes: [{ id: takeId, generationId: job, assetId, status: 'done', url: '/result.png', posterUrl: null, favorite: false }] })
named.generations.push({ id: 'cycle-refused-job', projectId: cycleProject.id, generatorId: generatorB.id, createdAt: 1,
  draft: { ...generatorB.draft, prompt: 'Original failed prompt' }, priceCredits: 0,
  referenceInputs: [{ nodeId: resultA.id, takeId: resultA.takeId, assetId: 'cycle-asset-a' }],
  takes: [{ id: 'cycle-refused-take', generationId: 'cycle-refused-job', status: 'failed', refusal: 'sound', url: null, posterUrl: null, favorite: false }] })
cycleProject.edges = [{ id: 'a-output', from: generatorA.id, to: resultA.id },
  { id: 'b-output', from: generatorB.id, to: resultB.id }, { id: 'back-reference', from: resultB.id, to: generatorA.id, takeId: resultB.takeId }]
const beforeCycle = JSON.stringify(cycleProject), historyBeforeCycle = JSON.stringify(named.history[cycleProject.id])
assert.deepEqual(named.prepareSilentTake('cycle-refused-take'), { ok: false, error: 'This connection would create a loop.' })
assert.equal(JSON.stringify(cycleProject), beforeCycle, 'Cycle refusal leaves prompt and connections untouched')
assert.equal(JSON.stringify(named.history[cycleProject.id]), historyBeforeCycle, 'Cycle refusal creates no undo step')
assert.equal(named.credits, beforeTokens)
console.log('PASS: frozen sound recovery rejects a newly formed cycle atomically')

}

{
setActivePinia(createPinia())
const mixed = useStudioStore(); mixed.seed()
const project = mixed.projects[0], card = project.nodes.find(node => node.type === 'take')
const original = mixed.findTake(card.takeId)
original.generation.draft.mode = 'video'; original.take.assetId = 'shared-video'; original.take.posterUrl = '/still.jpg'
const clip = mixed.addReferenceNode(project.id, { id: 'shared-video', url: '/clip.mp4', name: 'Whole clip' }, 0, 0)
clip.assetId = 'shared-video'; clip.assetKind = 'video'; clip.durationS = 5; clip.posterUrl = '/still.jpg'
const generator = mixed.addGeneratorNode(project.id, 1400, 0, 'video')
mixed.updateDraft(project.id, generator.id, { modelId: 'seedance-2-0' })
assert.ok(mixed.connect(project.id, card.id, generator.id, 'start'))
assert.ok(mixed.connect(project.id, clip.id, generator.id))
const inputs = mixed.generatorInputState(project.id, generator.id)
assert.deepEqual(inputs.inputs.map(item => item.key), ['shared-video:image', 'shared-video:video'])
assert.equal(inputs.count, 2, 'A take still and the full video count as two different media inputs')
assert.equal(inputs.approximate, true); assert.equal(inputs.startIndex, 1)
for (let index = 0; index < 7; index++) {
 const reference = mixed.addReferenceNode(project.id, { id: `extra-${index}`, url: '/reference.jpg', name: `Extra ${index}` }, 0, 0)
 assert.ok(mixed.connect(project.id, reference.id, generator.id))
}
assert.equal(mixed.generatorInputState(project.id, generator.id).count, 9)
const extra = mixed.addReferenceNode(project.id, { id: 'over-limit', url: '/reference.jpg', name: 'One more' }, 0, 0)
assert.match(mixed.connectionError(project.id, extra.id, generator.id), /up to 9 references/)
assert.equal(mixed.connect(project.id, extra.id, generator.id), false, 'The media-kind distinction also applies to connection admission')
console.log('PASS: a generated video still and explicit full clip preserve separate identity, frame index, reference count and capacity')
}
