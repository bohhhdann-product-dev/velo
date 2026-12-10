// Real sheet UI + placement controller + canvas store; only navigation/project
// transport is deferred. No browser, account, provider or network is used.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import { createRenderer, h, markRaw, nextTick, shallowRef } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('~/')) return { url: new URL(`../app/${specifier.slice(2)}${specifier.endsWith('.vue') ? '' : '.ts'}`, import.meta.url).href, shortCircuit: true }
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts') && !specifier.endsWith('.ts')) return next(specifier + '.ts', context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.endsWith('/VModal.vue') || url.endsWith('/CharacterPhotoSlot.vue')) return {
      format: 'module', shortCircuit: true, source: 'export default { render() { return null } }',
    }
    let source
    if (url.endsWith('.vue')) {
      const { descriptor } = parse(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url) })
      source = `import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';\n` + compileScript(descriptor, { id: url, inlineTemplate: true }).content
    } else if (url.endsWith('.ts')) source = readFileSync(fileURLToPath(url), 'utf8')
    else return next(url, context)
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
  },
})
const { default: CharacterSheet } = await import('../app/features/characters/CharacterSheet.vue')
const { default: CharacterPhotoStage } = await import('../app/features/characters/CharacterPhotoStage.vue')
const { useCharacterPlacement } = await import('../app/features/characters/useCharacterPlacement.ts')
const { useStudioStore } = await import('../app/stores/studio.ts')
const { useWorkspaceStore } = await import('../app/stores/workspace.ts')
const { providePreferences } = await import('../app/shared/i18n/useLocale.ts')
const all = el => [el, ...el.children.flatMap(all)]
const text = el => [el.text, ...el.children.map(text)].join('')
const element = (type, text = '') => markRaw({ type, text, children: [], props: {}, parent: null })
const renderer = createRenderer({
  createElement: element, createText: text => element('#text', text), createComment: text => element('#comment', text),
  setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text; el.children = [] },
  patchProp: (el, key, _old, value) => { el.props[key] = value },
  insert(el, parent, anchor = null) { if (el.parent) this.remove(el); const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, el); el.parent = parent },
  remove(el) { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null },
  parentNode: el => el.parent, nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})
const person = { id: 'person', name: 'Mara', handle: 'mara', revision: 1, createdAt: 1, savedAt: 1,
  sheetUrl: '/sheet.webp', sheetAssetId: 'sheet', characterVersionId: 'reviewed-v1',
  face: { photos: {}, notes: '', approved: true }, body: { photos: {}, notes: '', approved: true } }
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const settle = async () => { for (let i = 0; i < 5; i++) { await Promise.resolve(); await nextTick() } }
const previousNavigate = globalThis.navigateTo, previousFetch = globalThis.fetch
globalThis.fetch = () => { throw new Error('This regression must not make network requests') }
function mounted(withProject = true) {
  const pinia = createPinia(); setActivePinia(pinia)
  const studio = useStudioStore(pinia), workspace = useWorkspaceStore(pinia)
  if (withProject) studio.createProject('Placement QA')
  workspace.live = true
  studio.seed = () => {}
  let placement
  const root = element('root'), app = renderer.createApp({ setup() {
    placement = useCharacterPlacement()
    providePreferences(shallowRef('uk'), shallowRef('light'))
    return () => h('main', [
      h(CharacterSheet, { character: person, placing: placement.placing.value,
        onUseImage: () => placement.useInImage(person), onUseVideo: () => placement.useInVideo(person) }),
      h(CharacterPhotoStage, { character: { ...person, body: { ...person.body, approved: false } }, stage: 'body' }),
    ])
  } })
  app.use(pinia); app.mount(root)
  return { studio, placement, root, app,
    createFixtureProject(title) {
      workspace.live = false
      try { return studio.createProject(title) } finally { workspace.live = true }
    },
    primary: () => all(root).find(el => el.type === 'button' && /Використати для зображення|Використати у відео|Відкриваємо полотно/.test(text(el))),
    nodes: () => studio.projects.flatMap(project => project.nodes).filter(node => node.type === 'generator'),
    close() { app.unmount(); studio.resetPrivate(); workspace.disconnect() },
  }
}
try {
  // Two activations before Vue renders the disabled state must still be atomic.
  const view = mounted(), nav = deferred(), destinations = []
  globalThis.navigateTo = path => { destinations.push(path); return nav.promise }
  const originalCount = view.nodes().length, button = view.primary()
  button.props.onClick(); button.props.onClick()
  view.studio.generationCapabilities = { ...view.studio.generationCapabilities, enabled: true, characterVideo: true, modelSettings: {} }
  await view.placement.useInVideo(person)
  await settle()
  assert.equal(view.nodes().length, originalCount + 1, 'Rapid click and image/video switching create only one node')
  assert.equal(destinations.length, 1)
  assert.equal(view.primary().props.disabled, true, 'Pending navigation disables the rendered sheet action')
  assert.equal(view.primary().props['aria-busy'], true)
  assert.match(text(view.primary()), /Відкриваємо полотно/)
  assert.match(text(view.root), /Додайте фото спереду на повний зріст/)
  assert.doesNotMatch(text(view.root), /Додайте фото анфас/)
  nav.reject(new Error('Navigation failed')); await settle()
  assert.equal(view.placement.placing.value, false)
  assert.equal(view.primary().props.disabled, false, 'Failed navigation allows retry')
  globalThis.navigateTo = path => { destinations.push(path); return Promise.resolve(false) }
  await view.placement.useInImage(person)
  assert.equal(view.nodes().length, originalCount + 1, 'Retry and aborted navigation preserve the existing node')
  globalThis.navigateTo = path => { destinations.push(path); return Promise.resolve() }
  await view.placement.useInImage(person)
  assert.equal(view.nodes().length, originalCount + 1, 'Successful retry also reuses that placement')
  await view.placement.editSheet(person, 'Shoulder-length hair')
  const editNode = view.nodes().at(-1)
  assert.match(editNode.draft.prompt, /@mara/)
  assert.match(editNode.draft.prompt, /Requested change: Shoulder-length hair/)
  assert.equal(editNode.draft.aspect, '16:9')
  assert.equal(editNode.draft.count, 1)
  const afterEditCount = view.nodes().length
  await view.placement.editSheet(person, 'Shoulder-length hair')
  assert.equal(view.nodes().length, afterEditCount, 'Retry reopens the same sheet edit, without generating or changing the character')
  assert.equal(person.characterVersionId, 'reviewed-v1')
  view.close()

  // Creating the first project is part of the same guarded action.
  const empty = mounted(false), creating = deferred(); let creates = 0
  empty.studio.createProjectAsync = async () => { creates++; await creating.promise; return empty.createFixtureProject('First project') }
  globalThis.navigateTo = async () => {}
  empty.primary().props.onClick(); empty.primary().props.onClick()
  empty.studio.generationCapabilities = { ...empty.studio.generationCapabilities, enabled: true, characterVideo: true, modelSettings: {} }
  await empty.placement.useInVideo(person); await settle()
  assert.equal(creates, 1)
  assert.equal(empty.primary().props.disabled, true)
  creating.reject(new Error('Create failed')); await settle()
  assert.equal(empty.placement.placing.value, false)
  assert.equal(empty.nodes().length, 0)
  empty.studio.createProjectAsync = async () => { creates++; return empty.createFixtureProject('Retry') }
  await empty.placement.useInImage(person)
  assert.equal(creates, 2, 'A rejected project creation can be retried')
  assert.equal(empty.nodes().length, 2, 'Retry adds one character generator beside the project default')
  empty.close()

  // Leaving while project creation is pending must not place a late node.
  const abandoned = mounted(false), lateCreate = deferred()
  abandoned.studio.createProjectAsync = async () => { await lateCreate.promise; return abandoned.createFixtureProject('Late project') }
  const pending = abandoned.placement.useInImage(person)
  abandoned.app.unmount()
  lateCreate.resolve(); await pending
  assert.equal(abandoned.nodes().length, 1, 'Only the new project default exists after leaving; no character was placed')
  abandoned.studio.resetPrivate()
} finally {
  if (previousNavigate === undefined) delete globalThis.navigateTo
  else globalThis.navigateTo = previousNavigate
  globalThis.fetch = previousFetch
}
console.log('PASS: mounted character action deduplicates rapid clicks and mode changes, waits for navigation, retries without duplicate nodes, and stops after unmount; body copy is specific')
