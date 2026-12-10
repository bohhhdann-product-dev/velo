// Mounted character title editing and draft restoration; synthetic transport only.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import { createRenderer, h, markRaw, nextTick, reactive } from 'vue'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '~/stores/workspace') return { url: 'vela-title:workspace', shortCircuit: true }
    if (specifier.startsWith('~/')) return { url: new URL(`../app/${specifier.slice(2)}${specifier.endsWith('.vue') ? '' : '.ts'}`, import.meta.url).href, shortCircuit: true }
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts') && !specifier.endsWith('.ts')) return next(specifier + '.ts', context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'vela-title:workspace') return { format: 'module', shortCircuit: true, source: 'export const useWorkspaceStore = () => globalThis.__titleWorkspace' }
    let source
    if (url.endsWith('.vue')) {
      const { descriptor } = parse(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url) })
      source = `import { computed, shallowRef, watch, onBeforeUnmount, useTemplateRef, nextTick } from 'vue';\n` + compileScript(descriptor, { id: url, inlineTemplate: true }).content
    } else if (url.endsWith('.ts')) source = readFileSync(fileURLToPath(url), 'utf8')
    else return next(url, context)
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
  },
})
const element = (type, text = '') => markRaw({ type, text, children: [], props: {}, parent: null, focus() { this.focused = true }, select() { this.selected = true } })
const renderer = createRenderer({
  createElement: type => element(type), createText: text => element('#text', text), createComment: text => element('#comment', text),
  setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text; el.children = [] },
  patchProp: (el, key, _old, value) => { el.props[key] = value },
  insert(el, parent, anchor = null) { if (el.parent) this.remove(el); const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, el); el.parent = parent },
  remove(el) { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null },
  parentNode: el => el.parent, nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})
const all = el => [el, ...el.children.flatMap(all)]
const text = el => el.type === '#comment' ? '' : [el.text, ...el.children.map(text)].join('')
const settle = async () => { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick() } }
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const { default: CharacterNameTitle } = await import('../app/features/characters/CharacterNameTitle.vue')
const props = reactive({ name: 'Mia', editable: true, blocked: false })
let respond = async name => { props.name = name }
const calls = []
const root = element('root')
const app = renderer.createApp({ render: () => h(CharacterNameTitle, { ...props, save: async name => { calls.push(name); await respond(name) } }) })
const byLabel = label => all(root).find(el => el.props['aria-label'] === label)
const field = () => all(root).find(el => el.type === 'input')
const type = value => field().props.onInput({ target: { value } })
const submit = () => all(root).find(el => el.type === 'form').props.onSubmit({ preventDefault() {} })
const escape = (isComposing = false) => all(root).find(el => el.type === 'form').props.onKeydown({ key: 'Escape', isComposing, preventDefault() {}, stopPropagation() {} })
const originalFetch = globalThis.fetch
globalThis.fetch = () => { throw new Error('Unexpected network access') }
try {
  app.mount(root); await settle()
  await byLabel('Rename character').props.onClick(); await settle()
  assert.equal(field().props.value, 'Mia')
  assert.equal(field().selected, true)
  assert.equal(field().props.maxlength, '60')
  type('  Mila  '); await submit(); await settle()
  assert.deepEqual(calls, ['Mila'])
  assert.match(text(root), /Mila/)
  assert.equal(field(), undefined)
  assert.equal(byLabel('Rename character').focused, true)

  await byLabel('Rename character').props.onClick(); await settle(); type('Half typed')
  props.name = 'Server refresh'; await settle()
  assert.equal(field().props.value, 'Half typed', 'Incoming data cannot erase active editing')
  escape(true); await settle(); assert.ok(field(), 'IME Escape does not cancel')
  escape(); await settle()
  assert.equal(calls.length, 1, 'Cancel before saving never overwrites concurrent data')
  assert.match(text(root), /Server refresh/)

  await byLabel('Rename character').props.onClick(); await settle(); type('Nora')
  const pending = deferred(); respond = () => pending.promise
  const saving = submit(); await settle(); await submit()
  assert.equal(calls.length, 2, 'Repeated Enter cannot duplicate a save')
  assert.equal(byLabel('Cancel').props.disabled, true)
  pending.reject(new Error('Response lost')); await saving; await settle()
  assert.equal(field().props.value, 'Nora')
  assert.equal(field().props['aria-invalid'], true)
  assert.match(text(root), /Could not save the name/)
  respond = async name => { props.name = name }
  await submit(); await settle()
  assert.equal(calls.at(-1), 'Nora')
  assert.equal(field(), undefined)

  await byLabel('Rename character').props.onClick(); await settle(); type('Unconfirmed')
  respond = async name => { props.name = name; throw new Error('Lost response after save') }
  await submit(); await settle()
  respond = async name => { props.name = name }
  await byLabel('Cancel').props.onClick(); await settle()
  assert.equal(calls.at(-1), 'Nora', 'Cancel after uncertain save restores through persistence')
  assert.match(text(root), /Nora/)

  await byLabel('Rename character').props.onClick(); await settle(); type('Wait')
  props.blocked = true; await settle(); const count = calls.length
  await submit(); await settle(); assert.equal(calls.length, count)
  assert.equal(byLabel('Save name').props.disabled, true)
  assert.equal(byLabel('Cancel').props.disabled, false)
  escape(); await settle(); assert.equal(field(), undefined, 'Unsubmitted edit can close while another action is busy')
  props.blocked = false; await settle()
  props.editable = false; await settle()
  assert.equal(byLabel('Rename character'), undefined, 'Saved characters retain published identity')
  console.log('PASS: inline rename, focus, IME, cancel, server refresh, single-flight, failure/retry and uncertain cancellation')
} finally { app.unmount(); globalThis.fetch = originalFetch }

const { createPinia, setActivePinia } = await import('pinia')
const previousWorkspace = globalThis.__titleWorkspace
globalThis.__titleWorkspace = reactive({ live: false, sessionVersion: 1 })
try {
  setActivePinia(createPinia())
  const { useCharactersStore } = await import('../app/stores/characters.ts')
  const characters = useCharactersStore()
  const character = characters.create()
  characters.updateIdentity(character.id, { name: 'First' })
  characters.updateIdentity(character.id, { name: 'Second' })
  assert.equal(character.handle, 'second')
  characters.updateIdentity(character.id, { handle: 'my_handle' })
  characters.updateIdentity(character.id, { name: 'Third' })
  assert.equal(character.handle, 'my_handle', 'A chosen handle survives rename')
  const photo = { id: 'photo', url: '/test.jpg', name: 'Synthetic' }
  characters.setPhoto(character.id, 'face', 'front', photo)
  characters.setPhoto(character.id, 'body', 'front', photo)
  characters.approve(character.id, 'face'); characters.approve(character.id, 'body')
  characters.setSheet(character.id, '/sheet.jpg', character.revision)
  assert.equal(characters.save(character.id), '')
  characters.updateNotes(character.id, 'body', 'Unpublished edit')
  assert.equal(characters.saved[0].sheetUrl, '/sheet.jpg')
  await characters.discardDraft(character.id)
  assert.equal(character.body.notes, '')
  assert.equal(character.sheetUrl, '/sheet.jpg')
  assert.ok(character.savedAt)
  console.log('PASS: automatic/custom handles and discard restores a published character from reactive state')
} finally { globalThis.__titleWorkspace = previousWorkspace }
