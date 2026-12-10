// Mount the actual prompt components and generator with a tiny in-memory Vue renderer.
// Only unrelated UI shells are stubbed; input, clear, expand, watchers and store are real.
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import assert from 'node:assert/strict'
import { createRenderer, h, nextTick, markRaw } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useWorkspaceStore } from '../app/stores/workspace.ts'
import { useStudioStore } from '../app/stores/studio.ts'
import { useBillingStore } from '../app/stores/billing.ts'
import { projectPayload } from '../app/shared/persistence/projectPayload.ts'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('.vue')) {
      const url = specifier.startsWith('~/')
        ? new URL(`../app/${specifier.slice(2)}`, import.meta.url).href
        : new URL(specifier, context.parentURL).href
      return { url, shortCircuit: true }
    }
    if (specifier === 'reka-ui' && /(PromptField|ReferenceChips)\.vue$/.test(context.parentURL ?? ''))
      return { url: new URL('./test-popover.stub.js', import.meta.url).href, shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.endsWith('/test-popover.stub.js')) return { format: 'module', shortCircuit: true, source: `
      import { h } from 'vue';
      const Shell = { render() { return h('div', this.$slots.default?.()) } };
      export const PopoverRoot = Shell, PopoverAnchor = Shell, PopoverContent = Shell, PopoverTrigger = Shell;
      export const PopoverPortal = { render() { return null } };
    ` }
    if (!url.endsWith('.vue')) return next(url, context)
    if (!/\/(GeneratorNode|PromptEditor|PromptField|ReferenceChips)\.vue$/.test(url)) return {
      format: 'module', shortCircuit: true, source: `import { h } from 'vue';
      export default { props: ['open'], render() {
        return this.open === false ? null : h('div', [this.$slots.default?.(), this.$slots.ports?.()])
      } }`,
    }
    const { descriptor } = parse(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url) })
    const script = compileScript(descriptor, { id: url, inlineTemplate: true })
    const autoImports = `import { shallowRef, ref, computed, watch, nextTick, useTemplateRef, useId, onBeforeUnmount } from 'vue';\n`
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(autoImports + script.content, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText }
  },
})
let focused
function element(type, text = '') {
  return markRaw({ type, text, children: [], props: {}, parent: null,
    focus() { focused = this },
    setSelectionRange(start, end, direction = 'none') {
      this.selectionStart = start; this.selectionEnd = end; this.selectionDirection = direction
    } })
}
const renderer = createRenderer({
  createElement: element, createText: (text) => element('#text', text), createComment: (text) => element('#comment', text),
  setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text; el.children = [] },
  patchProp: (el, key, _old, value) => { el.props[key] = value; if (key === 'value') el.value = value },
  insert(el, parent, anchor = null) {
    if (el.parent) this.remove(el)
    const i = anchor ? parent.children.indexOf(anchor) : -1
    parent.children.splice(i < 0 ? parent.children.length : i, 0, el); el.parent = parent
  },
  remove(el) { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null },
  parentNode: (el) => el.parent,
  nextSibling: (el) => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})
const { default: GeneratorNode } = await import('../app/features/canvas/GeneratorNode.vue')
const pinia = createPinia()
setActivePinia(pinia)
const studio = useStudioStore()
const project = studio.createProject('Prompt clear')
const id = project.nodes[0].id
const node = () => project.nodes.find((n) => n.id === id)
const app = renderer.createApp({ render: () => h(GeneratorNode, { node: node(), projectId: project.id, selected: true }) })
app.use(pinia)
app.component('NuxtLink', { render() { return h('a', this.$slots.default?.()) } })
const root = element('root')
app.mount(root)
function all(el = root) { return [el, ...el.children.flatMap((child) => all(child))] }
function buttons(label) { return all().filter((el) => el.type === 'button' && el.props['aria-label'] === label) }
function fields() { return all().filter((el) => el.type === 'textarea') }
async function click(el) { await el.props.onClick({ stopPropagation() {}, preventDefault() {} }); await nextTick() }
async function input(el, value) {
  el.value = value; el.selectionStart = el.selectionEnd = value.length
  el.props.onInput({ target: el }); await nextTick()
}
async function typeRapidly(el, text, tickEvery) {
  await input(el, '')
  for (let index = 0; index < text.length; index++) {
    el.value += text[index]
    el.selectionStart = el.selectionEnd = el.value.length
    el.props.onInput({ target: el })
    if ((index + 1) % tickEvery === 0) await nextTick()
  }
  await nextTick()
  assert.equal(el.value, text, `rapid input keeps every character (tick every ${tickEvery})`)
}
async function keydown(el, key, modifiers = {}) {
  const event = { key, target: el, defaultPrevented: false, ...modifiers,
    preventDefault() { this.defaultPrevented = true } }
  el.props.onKeydown(event)
  await nextTick()
  return event.defaultPrevented
}
const rapidPrompt = 'Slow cinematic push through the forest, soft sunlight, gentle leaves moving.'
for (const tickEvery of [1, 3, Infinity]) await typeRapidly(fields()[0], rapidPrompt, tickEvery)
assert.equal(node().draft.prompt, '', 'rapid demo typing stays local until commit')
await input(fields()[0], '')
assert.equal(await keydown(fields()[0], 'z', { metaKey: true }), false, 'ordinary native Undo remains available')
assert.equal(buttons('Clear prompt').length, 0)
await input(fields()[0], '  Uncommitted @\n')
const clipboardWrites = []
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { async writeText(text) { clipboardWrites.push(text) } } } })
assert.equal(buttons('Copy prompt').length, 1)
await click(buttons('Copy prompt')[0])
assert.deepEqual(clipboardWrites, ['  Uncommitted @\n'], 'copy preserves raw pending text and mention')
assert.equal(fields()[0].value, '  Uncommitted @\n')
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { async writeText() { throw new Error('Denied') } } } })
await click(buttons('Copy prompt')[0])
assert.equal(fields()[0].value, '  Uncommitted @\n', 'clipboard rejection does not change the prompt')
if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator)
else delete globalThis.navigator

assert.equal(node().draft.prompt, '', 'demo editing waits for commit')
fields()[0].setSelectionRange(2, 7, 'backward')
await click(buttons('Clear prompt')[0])
assert.equal(node().draft.prompt, '')
assert.equal(projectPayload(project).nodes[0].draft.prompt, '')
assert.equal(fields()[0].props.role, undefined, 'clear closes the mention menu')
assert.equal(focused, fields()[0])
assert.equal(buttons('Clear prompt').length, 0)
assert.equal(await keydown(fields()[0], 'z', { metaKey: true }), true)
assert.equal(node().draft.prompt, '  Uncommitted @\n', 'one Undo restores the text visible before Clear')
assert.equal(fields()[0].value, '  Uncommitted @\n')
assert.equal(fields()[0].selectionStart, 2)
assert.equal(fields()[0].selectionEnd, 7)
assert.equal(fields()[0].selectionDirection, 'backward')
assert.equal(await keydown(fields()[0], 'Z', { metaKey: true, shiftKey: true }), true)
assert.equal(fields()[0].value, '')
assert.equal(fields()[0].selectionStart, 0)
assert.equal(fields()[0].selectionEnd, 0)
await click(buttons('Expand prompt')[0])
assert.equal(fields().length, 2)
await input(fields()[1], 'Expanded scene')
await click(buttons('Clear prompt')[1])
assert.ok(fields().every((el) => el.value === ''))
assert.equal(node().draft.prompt, '')
assert.equal(focused, fields()[1])
assert.equal(await keydown(fields()[1], 'z', { ctrlKey: true, isComposing: true }), false)
assert.equal(await keydown(fields()[1], 'z', { metaKey: true, keyCode: 229 }), false)
assert.equal(await keydown(fields()[1], 'z', { metaKey: true, altKey: true }), false)
assert.equal(node().draft.prompt, '', 'IME shortcut never travels canvas history')
assert.equal(await keydown(fields()[1], 'z', { ctrlKey: true }), true)
assert.ok(fields().every((el) => el.value === 'Expanded scene'))
assert.equal(projectPayload(project).nodes[0].draft.prompt, 'Expanded scene')
assert.equal(await keydown(fields()[1], 'y', { ctrlKey: true }), true, 'Windows Redo clears again')
assert.equal(node().draft.prompt, '')
// Clear is editor-scoped, so switching fields retains its Undo.
assert.equal(await keydown(fields()[0], 'z', { metaKey: true }), true)
await input(fields()[1], 'Expanded scene typed')
assert.equal(await keydown(fields()[1], 'z', { metaKey: true }), false, 'typing relinquishes shortcut to native Undo')
assert.equal(await keydown(fields()[1], 'y', { ctrlKey: true }), false, 'typing invalidates Clear Redo')
await click(buttons('Clear prompt')[1])
fields()[1].props.onCompositionstart()
assert.equal(await keydown(fields()[1], 'z', { metaKey: true }), false, 'composition invalidates stale Clear history')
await input(fields()[1], 'Typing after clear')
await click(buttons('Clear prompt')[1])
await input(fields()[1], 'New text')
assert.equal(await keydown(fields()[1], 'z', { metaKey: true }), false, 'typing after Clear keeps native Undo')
assert.equal(fields()[1].value, 'New text', 'no old clear text is resurrected')
await input(fields()[1], 'Clear before a graph edit')
await click(buttons('Clear prompt')[1])
studio.addGeneratorNode(project.id, 900, 0)
assert.equal(await keydown(fields()[1], 'z', { metaKey: true }), false, 'field cannot undo an unrelated graph operation')
await input(fields()[1], 'Toolbar fallback')
await click(buttons('Clear prompt')[1])
studio.travel(project.id, 'past'); await nextTick()
assert.equal(fields()[1].value, 'Toolbar fallback')
assert.equal(await keydown(fields()[1], 'z', { metaKey: true }), false, 'toolbar travel invalidates field Clear history')
// Exercise the live autosave queue without credentials or a network transport.
const workspace = useWorkspaceStore()
workspace.live = true
const saves = []
workspace.request = async (path, options) => {
  assert.equal(path, `/api/projects/${project.id}`)
  assert.equal(options.method, 'PUT')
  saves.push(structuredClone(options.body))
  return { project: { ...project, revision: options.body.expectedRevision + 1 } }
}
studio.hydrateLive([project], [])
for (const tickEvery of [1, 3, Infinity]) {
  await typeRapidly(fields()[1], rapidPrompt, tickEvery)
  assert.equal(node().draft.prompt, rapidPrompt, 'live autosave sees the full rapid input')
  assert.ok(fields().every((el) => el.value === rapidPrompt), 'inline and expanded prompts retain the same full text')
}
await input(fields()[1], 'Live scene')
assert.equal(node().draft.prompt, 'Live scene', 'live edit reaches the store immediately')
await studio.retryProjectSave(project.id)
await click(buttons('Clear prompt')[1])
await studio.retryProjectSave(project.id)
assert.equal(saves.at(-1).nodes[0].draft.prompt, '', 'clear is persisted by the real save queue')
assert.equal(await keydown(fields()[1], 'z', { metaKey: true }), true)
await studio.retryProjectSave(project.id)
assert.equal(saves.at(-1).nodes[0].draft.prompt, 'Live scene', 'undo is persisted too')
app.unmount()
studio.resetPrivate()
console.log('PASS: mounted rapid prompt input, pending-edit commit, clear, expanded editor sync, focus, mention dismissal, save payload, live autosave, keyboard undo/redo, selection restoration, typing/IME/graph-edit isolation')

// The actual generator keeps provider sound defaults without a visible toggle.
workspace.live = false
const controlsProject = studio.createProject('Model controls')
const controlsNode = studio.addGeneratorNode(controlsProject.id, 0, 0, 'video')
const controls = () => studio.project(controlsProject.id).nodes.find(item => item.id === controlsNode.id)
let continued = 0, generated = 0
const controlsApp = renderer.createApp({ render: () => h(GeneratorNode, { node: controls(), projectId: controlsProject.id, selected: true, onContinue: () => continued++, onRun: () => generated++ }) })
controlsApp.use(pinia)
controlsApp.component('NuxtLink', { render() { return h('a', this.$slots.default?.()) } })
controlsApp.mount(root)
const text = el => ['#comment', 'svg'].includes(el.type) ? '' : el.text + el.children.map(text).join('')
const namedButton = label => all().find(el => el.type === 'button' && text(el).trim() === label)
assert.equal(controls().draft.sound, true)
assert.equal(namedButton('Sound on'), undefined)
assert.equal(namedButton('Sound off'), undefined)
studio.updateDraft(controlsProject.id, controlsNode.id, { sound: false })
await nextTick()
assert.equal(projectPayload(controlsProject).nodes.find(item => item.id === controlsNode.id).draft.sound, false, 'Previously saved sound settings are preserved')
await click(buttons('Continue from this generator')[0])
assert.equal(continued, 1)
assert.equal(generated, 0, 'Output socket opens continuation, never submits a paid generation')
const start = studio.addReferenceNode(controlsProject.id, { id: 'opening', url: '/opening.png', name: 'Opening' }, -300, 0)
const end = studio.addReferenceNode(controlsProject.id, { id: 'closing', url: '/closing.png', name: 'Closing' }, -300, 300)
const scene = studio.addReferenceNode(controlsProject.id, { id: 'scene', url: '/scene.png', name: 'Scene' }, -300, 600)
assert.ok(studio.connect(controlsProject.id, end.id, controlsNode.id, 'end'))
await nextTick()
assert.match(text(root), /Ends close to it, not exactly/)
assert.equal(all().find(el => el.props['aria-label'] === 'Add a reference').props.disabled, false)
assert.ok(studio.connect(controlsProject.id, start.id, controlsNode.id, 'start'))
await nextTick()
assert.match(text(root), /Exact opening frame/)
assert.match(text(root), /Exact closing frame/)
assert.match(text(root), /From first frame/)
assert.ok(studio.connect(controlsProject.id, scene.id, controlsNode.id))
await nextTick()
assert.match(text(root), /Starts close to it, not exactly/)
assert.match(text(root), /Ends close to it, not exactly/)
assert.equal(text(root).includes('From first frame'), false, 'Mixed mode exposes the requested aspect ratio')
studio.updateDraft(controlsProject.id, controlsNode.id, { modelId: 'minimax-h3' })
await nextTick()
assert.equal(namedButton('Sound on'), undefined)
assert.equal(namedButton('Sound off'), undefined)
assert.equal(all().find(el => el.props['aria-label'] === 'Add a reference').props.disabled, true)
studio.updateDraft(controlsProject.id, controlsNode.id, { mode: 'image', modelId: 'seedream-5-pro' })
await nextTick()
assert.equal(namedButton('Sound on'), undefined, 'Image generators never show a sound control')
const modelOptions = () => all().find(el => el.props.options?.some(option => option.value === 'seedream-5-pro'))?.props.options
studio.updateDraft(controlsProject.id, controlsNode.id, { count: 3, imageQuality: '2k' })
await nextTick()
assert.equal(modelOptions().find(option => option.value === 'seedream-5-pro').tokens, 504, 'Picker includes output count, quality and all three connected images')
assert.equal(modelOptions().find(option => option.value === 'seedream-5-5').tokens, 312, 'Each model uses its own reference tariff')
assert.equal(modelOptions().find(option => option.value === controls().draft.modelId).tokens, studio.generationQuote(controlsProject.id, controlsNode.id).totalTokens, 'Selected picker amount matches the admitted quote')
studio.updateDraft(controlsProject.id, controlsNode.id, { count: 1, imageQuality: '1k' })
await nextTick()
assert.equal(modelOptions().find(option => option.value === 'seedream-5-pro').tokens, 90, 'Picker reacts to changed settings immediately')
const billing = useBillingStore()
workspace.live = true
billing.wallet = { availableTokens: 10000, discountPercent: 25 }
await nextTick()
assert.equal(modelOptions().find(option => option.value === 'seedream-5-pro').tokens, 68, 'Account discount applies after the per-output reference-inclusive price')
assert.equal(modelOptions().find(option => option.value === 'seedream-5-pro').tokens, studio.generationQuote(controlsProject.id, controlsNode.id).totalTokens)
workspace.live = false
studio.updateDraft(controlsProject.id, controlsNode.id, { mode: 'video', modelId: 'minimax-h3' })
workspace.live = true
await nextTick()
const videoOptions = all().find(el => el.props.options?.some(option => option.value === 'minimax-h3')).props.options
assert.equal(videoOptions.find(option => option.value === 'minimax-h3').tokens, null, 'Unknown Voplica tariffs cannot display invented costs')
workspace.live = false

controlsApp.unmount()
studio.resetPrivate()
console.log('PASS: hidden sound control preserves saved state, actionable output socket, frame guidance, aspect control and unsupported-model UI')
