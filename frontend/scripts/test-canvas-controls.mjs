// Real CanvasBoard pointer handlers and NodeFrame/NodePalette, with deterministic
// layout supplied by the renderer. No browser, provider or live account is used.
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import assert from 'node:assert/strict'
import { createRenderer, h, nextTick, markRaw } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('~/')) return { url: new URL(`../app/${specifier.slice(2)}${specifier.endsWith('.vue') ? '' : '.ts'}`, import.meta.url).href, shortCircuit: true }
    if (specifier.startsWith('.') && !/\.(vue|ts|mjs)$/.test(specifier) && /\.(vue|ts)$/.test(context.parentURL ?? '')) return next(specifier + '.ts', context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (!/\.(vue|ts)$/.test(url)) return next(url, context)
    let source = readFileSync(fileURLToPath(url), 'utf8')
    if (url.endsWith('.vue')) {
      if (/\/(GeneratorNode|ReferenceNode|TakeNode)\.vue$/.test(url)) return { format: 'module', shortCircuit: true, source: `
        import { h } from 'vue'; import NodeFrame from './NodeFrame.vue';
        export default { props: ['node', 'selected'], emits: ['continue', 'resizeStep'], render() {
          return h(NodeFrame, { title: 'Generator', width: 336 * (this.node.scale ?? 1), selected: this.selected,
            onResizeStep: delta => this.$emit('resizeStep', delta) }, {
              default: () => h('div', 'Content'), ports: () => h('button', { 'data-output': '', onClick: () => this.$emit('continue') }, 'Continue')
            });
        } }` }
      if (!/\/(CanvasBoard|NodeFrame|NodePalette)\.vue$/.test(url)) return { format: 'module', shortCircuit: true, source: 'export default { render() { return null } }' }
      const { descriptor } = parse(source, { filename: fileURLToPath(url) })
      source = `import { ref, shallowRef, computed, watch, nextTick, onMounted, onBeforeUnmount, useTemplateRef, useId } from 'vue';\n`
        + compileScript(descriptor, { id: url, inlineTemplate: true }).content
    }
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
  },
})
const { useStudioStore } = await import('../app/stores/studio.ts')
const { default: CanvasBoard } = await import('../app/features/canvas/CanvasBoard.vue')
const pinia = createPinia(); setActivePinia(pinia)
const studio = useStudioStore()
const project = studio.createProject('Canvas controls')
const id = project.nodes[0].id
project.revision = 0 // Restore the saved camera, do not auto-fit.
project.viewport = { x: 0, y: 0, scale: .5 }
const node = () => studio.project(project.id).nodes.find(item => item.id === id)
let focused
const walk = el => [el, ...el.children.flatMap(walk)]
function matches(el, selector) {
  return selector.split(',').some(part => {
    part = part.trim()
    if (part.startsWith('[')) {
      const [, key, value] = part.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/) ?? []
      return key in el.props && (value === undefined || el.props[key] === value)
    }
    if (part.startsWith('.')) return String(el.props.class ?? '').split(' ').includes(part.slice(1))
    return el.type === part
  })
}
function element(type, text = '') {
  return markRaw({ type, text, children: [], props: {}, parent: null, style: {}, dataset: {}, clientWidth: 1200, clientHeight: 900,
    offsetWidth: 280, offsetHeight: 200, captured: new Set(),
    focus() { focused = this }, select() {},
    addEventListener() {}, removeEventListener() {},
    setPointerCapture(id) { this.captured.add(id) }, hasPointerCapture(id) { return this.captured.has(id) }, releasePointerCapture(id) { this.captured.delete(id) },
    closest(selector) { return matches(this, selector) ? this : this.parent?.closest(selector) ?? null },
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null },
    querySelectorAll(selector) { return walk(this).slice(1).filter(el => matches(el, selector)) },
    contains(child) { return walk(this).includes(child) },
    getBoundingClientRect() {
      const scale = studio.project(project.id).viewport.scale
      const current = this.closest('[data-node-wrapper]')
      const item = studio.project(project.id).nodes.find(item => item.id === current?.dataset.id)
      return { left: 0, top: 0, width: 'data-node' in this.props ? parseFloat(this.props.style.width) * scale : 1200,
        height: 'data-node' in this.props ? 800 * (item?.scale ?? 1) * scale : 900 }
    },
  })
}
const renderer = createRenderer({
  createElement: element, createText: text => element('#text', text), createComment: text => element('#comment', text),
  setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text; el.children = [] },
  patchProp(el, key, _old, value) { el.props[key] = value; if (key.startsWith('data-')) el.dataset[key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value },
  insert(el, parent, anchor = null) { if (el.parent) this.remove(el); const i = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(i < 0 ? parent.children.length : i, 0, el); el.parent = parent },
  remove(el) { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null },
  parentNode: el => el.parent, nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})
const oldWindow = globalThis.window, oldDocument = globalThis.document, oldObserver = globalThis.ResizeObserver
globalThis.window = new EventTarget()
globalThis.document = Object.assign(new EventTarget(), { querySelector: () => null, elementFromPoint: () => null })
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
const root = element('root')
const app = renderer.createApp({ render: () => h(CanvasBoard, { projectId: project.id }) }); app.use(pinia); app.mount(root)
await nextTick(); await nextTick()
const board = () => root.querySelector('.vela-board')
const frame = () => root.querySelector('[data-node-wrapper]')
const handle = () => frame().querySelector('[data-resize]')
function event(target, clientX = 0, clientY = 0) { return { target, clientX, clientY, pointerId: 1, button: 0, preventDefault() {}, stopPropagation() {} } }
try {
  const position = { x: node().x, y: node().y }
  const past = studio.history[project.id]?.past.length ?? 0
  board().props.onPointerdown(event(handle()))
  assert.ok(board().hasPointerCapture(1), 'Resize captures the pointer before leaving the small corner')
  board().props.onPointermove(event(board(), 168, 0)); await nextTick()
  assert.equal(node().scale, 2, 'Horizontal drag changes width predictably even on a tall card at 50% camera zoom')
  assert.deepEqual({ x: node().x, y: node().y }, position, 'Resize does not move the node or pan the canvas')
  board().props.onPointermove(event(board(), 252, 0)); await nextTick()
  assert.equal(node().scale, 2.5)
  board().props.onPointerup(event(board(), 252, 0)); await nextTick()
  assert.equal(board().hasPointerCapture(1), false)
  assert.equal(studio.history[project.id].past.length, past + 1, 'Continuous resize creates one undo step')
  studio.travel(project.id, 'past'); await nextTick()
  assert.equal(node().scale ?? 1, 1)
  board().props.onPointerdown(event(handle()))
  board().props.onPointermove(event(board(), -1000, 0)); await nextTick()
  assert.equal(node().scale, .75, 'Shrinking stops at the readable minimum')
  board().props.onPointercancel(event(board())); await nextTick()
  board().props.onPointermove(event(board(), 1000, 0)); await nextTick()
  assert.equal(node().scale, .75, 'Cancelled pointer gestures cannot keep resizing')
  const beforeKeyboard = node().scale
  for (const handler of [handle().props.onKeydown].flat()) handler({ ...event(handle()), key: 'ArrowRight' })
  await nextTick()
  assert.equal(node().scale, beforeKeyboard + .1, 'Keyboard resize reaches the real store')
  const balance = studio.credits, count = studio.project(project.id).nodes.length
  frame().querySelector('[data-output]').props.onClick(); await nextTick(); await nextTick()
  const palette = root.querySelector('[data-canvas-popover]')
  assert.ok(palette)
  assert.match(walk(palette).map(el => el.text).join(' '), /Create a result first/)
  assert.equal(palette.querySelectorAll('button').length, 2, 'Image and video continuation are visible')
  assert.ok(palette.querySelectorAll('button').every(button => button.props.disabled), 'Unavailable outputs cannot be used as a reference')
  palette.props.onKeydown({ ...event(palette), key: 'Enter' }); await nextTick()
  assert.equal(studio.project(project.id).nodes.length, count)
  assert.equal(studio.credits, balance, 'Continuation menu cannot spend tokens')
  console.log('PASS: mounted pointer capture, horizontal resize at 50% zoom, shrink limit, atomic undo, cancel, keyboard resize and empty-output continuation menu')
} finally {
  app.unmount(); studio.resetPrivate()
  globalThis.window = oldWindow; globalThis.document = oldDocument; globalThis.ResizeObserver = oldObserver
}
