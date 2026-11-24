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
