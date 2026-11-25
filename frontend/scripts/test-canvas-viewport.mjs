// Exercise the actual mounted viewport composable; no browser or provider calls.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { createRenderer, h, shallowRef, nextTick } from 'vue'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('~/')) return { url: new URL(`../app/${specifier.slice(2)}.ts`, import.meta.url).href, shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (!url.endsWith('.ts')) return next(url, context)
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
  },
})
const { useCanvasViewport } = await import('../app/features/canvas/composables/useCanvasViewport.ts')
const host = createRenderer({
  createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  insert() {}, remove() {}, setText() {}, setElementText() {}, patchProp() {},
  parentNode: () => null, nextSibling: () => null,
})
let observed = 0, disconnected = 0
const originalObserver = globalThis.ResizeObserver
const originalStyle = globalThis.getComputedStyle
globalThis.ResizeObserver = class { observe() { observed++ } disconnect() { disconnected++ } }
globalThis.getComputedStyle = element => element.style
const canvas = { clientWidth: 1000, clientHeight: 800, style: {}, getBoundingClientRect: () => ({ left: 20, top: 40 }) }
const layer = { style: {} }
const project = shallowRef({ revision: 1, viewport: { x: 0, y: 0, scale: 1 } })
let viewport
const app = host.createApp({ setup() { viewport = useCanvasViewport(project, shallowRef(canvas), shallowRef(layer), () => []); return () => h('div') } })
app.mount({})
await nextTick(); await nextTick()
assert.equal(observed, 1)
function wheel(options) {
  let prevented = false
  viewport.onWheel({ target: canvas, clientX: 220, clientY: 240, deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false, ...options, preventDefault() { prevented = true } })
  return prevented
}
try {
  assert.ok(wheel({ deltaY: 100 }))
  assert.deepEqual({ ...viewport.view }, { x: 0, y: -100, scale: 1 }, 'mouse wheel pans instead of unexpectedly zooming')
  wheel({ deltaY: 3, deltaMode: 1 })
  assert.equal(viewport.view.y, -160, 'line units normalize')
  wheel({ deltaY: 1, deltaMode: 2 })
  assert.equal(viewport.view.y, -960, 'page units normalize')
  wheel({ deltaY: 45, shiftKey: true })
  assert.equal(viewport.view.x, -45)
  assert.equal(viewport.view.y, -960)
  wheel({ deltaX: 25, shiftKey: true })
  assert.equal(viewport.view.x, -70, 'browser-remapped Shift wheel is not applied twice')
  wheel({ deltaX: 12, deltaY: -8 })
  assert.equal(viewport.view.x, -82)
  assert.equal(viewport.view.y, -952)
  for (const modifier of ['ctrlKey', 'metaKey']) {
    const before = viewport.toWorld({ x: 200, y: 200 })
    wheel({ deltaY: -10, [modifier]: true })
    const after = viewport.toWorld({ x: 200, y: 200 })
    assert.ok(Math.abs(before.x - after.x) < 1e-8 && Math.abs(before.y - after.y) < 1e-8, 'zoom retains pointer anchor')
  }
  const scroller = { parentElement: canvas, scrollHeight: 500, clientHeight: 100, style: { overflowY: 'auto' } }
  const before = { ...viewport.view }
  assert.equal(wheel({ target: scroller, deltaY: 100 }), false)
  assert.deepEqual({ ...viewport.view }, before, 'prompt and menu scroll do not move the board')
  assert.ok(wheel({ target: scroller, ctrlKey: true, deltaY: 10 }))
  await nextTick()
  assert.deepEqual(project.value.viewport, { ...viewport.view }, 'camera changes persist to project')
  assert.match(layer.style.transform, /^translate/)
  app.unmount()
  assert.equal(disconnected, 1)
  console.log('Viewport gesture regressions passed: pan, Shift pan, anchored zoom, nested scroll, persistence and cleanup.')
} finally {
  globalThis.ResizeObserver = originalObserver
  globalThis.getComputedStyle = originalStyle
}

// Translated labels, pricing and recovery actions can change a rendered card's
// height. Groups and minimap dimensions must track that height without reading
// layout on every pointer movement.
const { computed } = await import('vue')
const { useCanvasNodeBounds } = await import('../app/features/canvas/composables/useCanvasNodeBounds.ts')
const { useCanvasSelection } = await import('../app/features/canvas/composables/useCanvasSelection.ts')
const { nodeSize, intersects } = await import('../app/entities/studio/geometry.ts')
const priorNodeObserver = globalThis.ResizeObserver
let resizeEntries, nodeObserverDisconnected = 0, layoutReads = 0
const observedCards = new Set()
globalThis.ResizeObserver = class {
  constructor(callback) { resizeEntries = callback }
  observe(card) { observedCards.add(card) }
  unobserve(card) { observedCards.delete(card) }
  disconnect() { nodeObserverDisconnected++; observedCards.clear() }
}
const cameraScale = shallowRef(2)
let appliedCameraScale = 1
function card(width, height) {
  return { width, height, getBoundingClientRect() {
    layoutReads++
    return { width: this.width * appliedCameraScale, height: this.height * appliedCameraScale }
  } }
}
const generatorCard = card(336, 500), referenceCard = card(208, 248)
const generatorWrapper = { querySelector: () => generatorCard }, referenceWrapper = { querySelector: () => referenceCard }
const generator = { id: 'generator', type: 'generator', draft: { mode: 'image' }, x: 0, y: 0, groupId: 'group' }
const reference = { id: 'reference', type: 'reference', x: 400, y: 0, groupId: 'group' }
const nodeProject = shallowRef({ nodes: [generator, reference], edges: [] })
let measurements, selection, minimapSizes, renderedRect, nodesMounted = false
const nodeApp = host.createApp({ setup() {
  measurements = useCanvasNodeBounds(() => cameraScale.value)
  measurements.register(generator.id, generatorWrapper)
  measurements.register(reference.id, referenceWrapper)
  renderedRect = node => {
    const size = measurements.sizeOf(node.id) ?? nodeSize(node)
    return { x: node.x, y: node.y - 34, w: size.w, h: size.h + 34 }
  }
  selection = useCanvasSelection(nodeProject, renderedRect)
  minimapSizes = computed(() => nodeProject.value.nodes.map(node => measurements.sizeOf(node.id) ?? nodeSize(node)))
  return () => h('div')
} })
try {
  nodeApp.mount({}); nodesMounted = true
  assert.equal(measurements.sizeOf(generator.id), undefined, 'initial layout waits for the camera transform flush')
  appliedCameraScale = cameraScale.value
  await nextTick(); await nextTick()
  assert.equal(observedCards.size, 2)
  assert.equal(measurements.sizeOf(generator.id).h, 500, 'camera transform is removed from measurements')
  assert.equal(minimapSizes.value[0].h, 500, 'minimap uses rendered height rather than the 429px estimate')
  assert.equal(selection.groups.value[0].bounds.h, 574, 'group includes the full card plus title and padding')
  const bottomSelection = { x: 10, y: 475, w: 20, h: 10 }
  const estimate = nodeSize(generator)
  assert.equal(intersects({ x: 0, y: -34, w: estimate.w, h: estimate.h + 34 }, bottomSelection), false, 'fixture extends below the old estimate')
  assert.equal(intersects(renderedRect(generator), bottomSelection), true, 'selection includes the visible bottom of the card')
  generatorCard.height = 720
  resizeEntries([{ target: generatorCard }])
  assert.equal(minimapSizes.value[0].h, 720, 'locale/recovery growth updates minimap dimensions')
  assert.equal(selection.groups.value[0].bounds.h, 794, 'existing group recomputes after growth')
  const readsAfterResize = layoutReads
  cameraScale.value = 0.5
  appliedCameraScale = cameraScale.value
  for (let i = 0; i < 100; i++) renderedRect(generator)
  assert.equal(layoutReads, readsAfterResize, 'selection reads use the cache without repeated DOM layout reads')
  assert.equal(minimapSizes.value[0].h, 720, 'zoom does not change world dimensions')
  generatorCard.height = 540
  resizeEntries([{ target: generatorCard }])
  assert.equal(measurements.sizeOf(generator.id).h, 540, 'later resize uses the current camera scale')
  measurements.register(generator.id, generatorWrapper)
  assert.equal(observedCards.size, 2, 'repeated Vue refs do not duplicate observation')
  generatorCard.height = 0
  resizeEntries([{ target: generatorCard }])
  assert.equal(measurements.sizeOf(generator.id).h, 540, 'transient zero-size layout preserves usable bounds')
  measurements.register(reference.id, null)
  assert.equal(measurements.sizeOf(reference.id), undefined)
  assert.equal(observedCards.has(referenceCard), false, 'removed cards are no longer observed')
  resizeEntries([{ target: referenceCard }])
  assert.equal(measurements.sizeOf(reference.id), undefined, 'late delivery cannot restore removed cards')
  nodeApp.unmount(); nodesMounted = false
  assert.equal(nodeObserverDisconnected, 1)
  assert.equal(observedCards.size, 0)
  resizeEntries([{ target: generatorCard }])
  assert.equal(measurements.sizeOf(generator.id), undefined, 'teardown ignores late observer delivery')
  console.log('Rendered node bounds passed: card growth, groups, minimap, camera normalization, cached reads and cleanup.')
} finally {
  if (nodesMounted) nodeApp.unmount()
  globalThis.ResizeObserver = priorNodeObserver
}
