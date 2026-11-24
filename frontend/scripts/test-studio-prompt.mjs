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
import { projectPayload } from '../app/shared/persistence/projectPayload.ts'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('.vue')) {
      const url = specifier.startsWith('~/')
        ? new URL(`../app/${specifier.slice(2)}`, import.meta.url).href
        : new URL(specifier, context.parentURL).href
      return { url, shortCircuit: true }
    }
    if (specifier === 'reka-ui' && context.parentURL?.endsWith('PromptField.vue'))
      return { url: new URL('./test-popover.stub.js', import.meta.url).href, shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.endsWith('/test-popover.stub.js')) return { format: 'module', shortCircuit: true, source: `
      import { h } from 'vue';
      const Shell = { render() { return h('div', this.$slots.default?.()) } };
      export const PopoverRoot = Shell, PopoverAnchor = Shell, PopoverContent = Shell;
      export const PopoverPortal = { render() { return null } };
    ` }
    if (!url.endsWith('.vue')) return next(url, context)
    if (!/\/(GeneratorNode|PromptEditor|PromptField)\.vue$/.test(url)) return {
      format: 'module', shortCircuit: true, source: `import { h } from 'vue';
      export default { props: ['open'], render() {
        return this.open === false ? null : h('div', this.$slots.default?.())
      } }`,
    }
    const { descriptor } = parse(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url) })
    const script = compileScript(descriptor, { id: url, inlineTemplate: true })
    const autoImports = `import { shallowRef, ref, computed, watch, nextTick, useTemplateRef, useId } from 'vue';\n`
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(autoImports + script.content, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText }
  },
})
let focused
function element(type, text = '') {
  return markRaw({ type, text, children: [], props: {}, parent: null,
    focus() { focused = this }, setSelectionRange() {} })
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
assert.equal(buttons('Clear prompt').length, 0)
await input(fields()[0], 'Uncommitted @')
assert.equal(node().draft.prompt, '', 'demo editing waits for commit')
await click(buttons('Clear prompt')[0])
assert.equal(node().draft.prompt, '')
assert.equal(projectPayload(project).nodes[0].draft.prompt, '')
assert.equal(fields()[0].props.role, undefined, 'clear closes the mention menu')
assert.equal(focused, fields()[0])
assert.equal(buttons('Clear prompt').length, 0)
studio.travel(project.id, 'past'); await nextTick()
assert.equal(node().draft.prompt, 'Uncommitted @', 'one Undo restores the text visible before Clear')
assert.equal(fields()[0].value, 'Uncommitted @')
studio.travel(project.id, 'future'); await nextTick()
assert.equal(fields()[0].value, '')
await click(buttons('Expand prompt')[0])
assert.equal(fields().length, 2)
await input(fields()[1], 'Expanded scene')
await click(buttons('Clear prompt')[1])
assert.ok(fields().every((el) => el.value === ''))
assert.equal(node().draft.prompt, '')
assert.equal(focused, fields()[1])
studio.travel(project.id, 'past'); await nextTick()
assert.ok(fields().every((el) => el.value === 'Expanded scene'))
assert.equal(projectPayload(project).nodes[0].draft.prompt, 'Expanded scene')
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
await input(fields()[1], 'Live scene')
assert.equal(node().draft.prompt, 'Live scene', 'live edit reaches the store immediately')
await studio.retryProjectSave(project.id)
await click(buttons('Clear prompt')[1])
await studio.retryProjectSave(project.id)
assert.equal(saves.at(-1).nodes[0].draft.prompt, '', 'clear is persisted by the real save queue')
studio.travel(project.id, 'past'); await nextTick()
await studio.retryProjectSave(project.id)
assert.equal(saves.at(-1).nodes[0].draft.prompt, 'Live scene', 'undo is persisted too')
app.unmount()
studio.resetPrivate()
console.log('PASS: mounted prompt clear, pending-edit commit, expanded editor sync, focus, mention dismissal, save payload, live autosave, undo/redo')
