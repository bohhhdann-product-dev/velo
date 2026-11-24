// Actual editor/result components with an in-memory renderer. Browser hit-testing
// and image encoding are separate from these state/event/retry regressions.
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import assert from 'node:assert/strict'
import { createRenderer, h, nextTick, markRaw, shallowRef } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('~/')) return { url: new URL(`../app/${specifier.slice(2)}${specifier.endsWith('.vue') ? '' : '.ts'}`, import.meta.url).href, shortCircuit: true }
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts') && !specifier.endsWith('.ts')) return next(specifier + '.ts', context)
    return next(specifier, context)
  },
  load(url, context, next) {
    let source
    if (url.endsWith('.vue')) {
      if (!/\/(ImageCropDialog|TakeNode)\.vue$/.test(url)) return { format: 'module', shortCircuit: true, source: `
        import { h } from 'vue'; export default { props: ['open'], render() {
          return this.open === false ? null : h('section', { 'data-open': this.open }, this.$slots.default?.())
        } }` }
      const { descriptor } = parse(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url) })
      source = `import { computed, shallowRef, watch, onBeforeUnmount, useTemplateRef } from 'vue';\n`
        + compileScript(descriptor, { id: url, inlineTemplate: true }).content
    } else if (url.endsWith('.ts')) source = readFileSync(fileURLToPath(url), 'utf8')
    else return next(url, context)
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText }
  },
})
const { useStudioStore } = await import('../app/stores/studio.ts')
const { useWorkspaceStore } = await import('../app/stores/workspace.ts')
const { default: ImageCropDialog } = await import('../app/features/canvas/ImageCropDialog.vue')
const { default: TakeNode } = await import('../app/features/canvas/TakeNode.vue')
function element(type, text = '') {
  return markRaw({ type, text, children: [], props: {}, parent: null, naturalWidth: 128, naturalHeight: 96,
    getBoundingClientRect: () => ({ width: 128, height: 96 }), setPointerCapture() {} })
}
const renderer = createRenderer({
  createElement: element, createText: (text) => element('#text', text), createComment: (text) => element('#comment', text),
  setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text; el.children = [] },
  patchProp: (el, key, _old, value) => { el.props[key] = value; if (key === 'value') el.value = value },
  insert(el, parent, anchor = null) {
    if (el.parent) this.remove(el)
    const index = anchor ? parent.children.indexOf(anchor) : -1
    parent.children.splice(index < 0 ? parent.children.length : index, 0, el); el.parent = parent
  },
  remove(el) { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null },
  parentNode: (el) => el.parent, nextSibling: (el) => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})
const all = (el) => [el, ...el.children.flatMap(all)]
const text = (el) => [el.text, ...el.children.map(text)].join('')
const event = () => ({ preventDefault() {}, stopPropagation() {} })
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r }); return { promise, resolve } }
const derived = { id: '22222222-2222-4222-8222-222222222222', name: 'Edited image', url: '/api/assets/edited/file?variant=preview', createdAt: 1 }
function setup(live = false) {
  const pinia = createPinia(); setActivePinia(pinia)
  const studio = useStudioStore(), workspace = useWorkspaceStore(), project = studio.createProject('Crop')
  const generation = { id: 'generation', projectId: project.id, createdAt: 1, draft: { ...project.nodes[0].draft }, priceCredits: 0,
    takes: [{ id: 'take', generationId: 'generation', status: 'done', assetId: '11111111-1111-4111-8111-111111111111', url: '/demo/source.jpg', posterUrl: null, favorite: false }] }
  const node = { id: 'result', type: 'take', takeId: 'take', generationId: 'generation', x: 500, y: 0 }
  project.nodes.push(node)
  studio.generations.push(generation)
  if (live) { workspace.live = true; workspace.connect('crop-user', async () => 'synthetic-test-token'); studio.hydrateLive([project], [], [generation]) }
  const source = shallowRef(null), saved = []
  const app = renderer.createApp({ render: () => h('main', [
    h(TakeNode, { node, selected: true, onEditImage() {
      const take = studio.findTake(node.takeId).take
      source.value = { projectId: project.id, nodeId: node.id, assetId: take.assetId, url: take.url, name: 'Image' }
    } }),
    h(ImageCropDialog, { source: source.value, onClose() { source.value = null }, onSaved(asset, from) {
      saved.push({ asset, from }); studio.addReferenceNode(from.projectId, asset, 900, 0)
    } }),
  ]) })
  app.use(pinia); const root = element('root'); app.mount(root)
  let mounted = true
  function unmount() { if (mounted) { app.unmount(); mounted = false } }
  const button = (label) => all(root).find((el) => el.type === 'button' && (el.props['aria-label'] === label || text(el).trim() === label))
  async function click(label) { const el = button(label); assert.ok(el, `button ${label} exists`); await el.props.onClick(event()); await nextTick() }
  const input = (label) => all(root).find((el) => el.type === 'label' && text(el).trim() === label)?.children.find((el) => el.type === 'input')
  async function change(label, value) { const el = input(label); assert.ok(el); el.value = value; el.props.onChange({ target: el }); await nextTick() }
  async function open() { await click('Edit image copy'); const img = all(root).find((el) => el.props.alt === 'Image to crop'); img.props.onLoad(); await nextTick(); return img }
  return { app, root, studio, workspace, project, source, saved, button, click, input, change, open, unmount,
    dispose() { unmount(); studio.resetPrivate(); workspace.disconnect(); studio.$dispose() } }
}
const originalDocument = globalThis.document, originalFetch = globalThis.fetch
let drawArguments
globalThis.document = { createElement(type) {
  assert.equal(type, 'canvas')
  return { getContext() { return { drawImage(...args) { drawArguments = args.slice(1) } } }, toDataURL: () => 'data:image/webp;base64,ZWRpdGVk' }
} }
try {
  const demo = setup()
  try {
    await demo.open()
    await demo.click('Square')
    assert.equal(demo.input('Left').value, 16)
    assert.equal(demo.input('Width').value, 96)
    const selection = all(demo.root).find((el) => el.props['aria-label']?.startsWith('Crop selection'))
    selection.props.onPointerdown({ button: 0, clientX: 10, clientY: 10, currentTarget: selection, pointerId: 1, preventDefault() {} })
    selection.props.onPointermove({ clientX: 100, clientY: 50 }); selection.props.onPointerup(); await nextTick()
    assert.equal(demo.input('Left').value, 32, 'drag stays inside source bounds')
    assert.equal(demo.input('Top').value, 0)
    await demo.change('Output width', 48)
    await demo.click('Cancel')
    assert.ok(demo.button('Discard changes'), 'dirty close requires an explicit discard')
    await demo.click('Keep editing')
    await demo.click('Save edited copy')
    assert.deepEqual(drawArguments, [32, 0, 96, 96, 0, 0, 48, 48], 'demo encoder receives the selected pixels and output size')
    assert.equal(demo.saved.length, 1)
    assert.equal(demo.source.value, null)
    const reference = demo.project.nodes.find((node) => node.type === 'reference')
    assert.equal(reference.url, demo.saved[0].asset.url)
    assert.ok(demo.project.nodes.some((node) => node.id === 'result'), 'original result card remains')
    const next = demo.studio.continueFrom(demo.project.id, reference.id, 'image')
    assert.equal(demo.studio.connectedReferences(demo.project.id, next.id)[0].url, demo.saved[0].asset.url, 'downstream references use the edited bytes')
  } finally { demo.dispose() }

  const live = setup(true), calls = []
  globalThis.fetch = async (path, options) => {
    assert.match(path, /^\/api\/assets\/.+\/crop$/)
    calls.push(JSON.parse(options.body))
    if (calls.length === 1) throw new TypeError('Synthetic lost crop response')
    return Response.json({ asset: derived })
  }
  try {
    const img = await live.open()
    assert.match(img.props.src, /variant=source$/, 'editor loads the immutable full-resolution source')
    await live.click('Square'); await live.click('Save edited copy')
    assert.ok(live.button('Retry save'))
    assert.equal(live.saved.length, 0)
    assert.ok(all(live.root).filter((el) => el.type === 'fieldset').every((el) => el.props.disabled), 'unconfirmed request keeps the original crop fixed')
    await live.click('Retry save')
    assert.deepEqual(calls[1], calls[0], 'uncertain retries preserve the crop and exact mutation identity')
    assert.equal(live.studio.library.filter((asset) => asset.id === derived.id).length, 1)
    assert.equal(live.project.nodes.filter((node) => node.assetId === derived.id).length, 1)
  } finally { live.dispose() }

  for (const transition of ['unmount', 'close', 'account-switch']) {
    const current = setup(true), started = deferred(), released = deferred()
    let attempts = 0
    globalThis.fetch = async () => { attempts++; started.resolve(); await released.promise; return Response.json({ asset: derived }) }
    await current.open(); await current.click('Square')
    const saveButton = current.button('Save edited copy')
    const save = saveButton.props.onClick(event())
    await started.promise
    saveButton.props.onClick(event())
    assert.equal(attempts, 1, 'repeated activation while saving does not submit again')
    if (transition === 'unmount') current.unmount()
    else if (transition === 'close') {
      await current.click('Cancel')
      assert.ok(current.button('Close editor'), 'a pending request never traps the user in the modal')
      current.button('Close editor').props.onClick(event())
      assert.equal(current.source.value, null)
    }
    else { current.workspace.disconnect(); current.studio.resetPrivate() }
    released.resolve(); await save; await nextTick()
    assert.equal(current.saved.length, 0, `${transition}: late response cannot place a card on another canvas`)
    if (transition === 'account-switch') assert.equal(current.studio.library.length, 0)
    else assert.equal(current.studio.library.filter((asset) => asset.id === derived.id).length, 1, 'confirmed late copy remains available in the same account library')
    current.dispose()
  }
} finally {
  if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument
  globalThis.fetch = originalFetch
}
console.log('PASS: mounted crop presets/coordinates/drag/resize/discard, real copy reference wiring, exact uncertain-save retry, duplicate-submit guard and teardown/account isolation')
