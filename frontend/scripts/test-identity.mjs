// Account-level mock KYC and creation UI. Synthetic transport only.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import { createRenderer, h, markRaw, nextTick, reactive, shallowRef } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('~/')) return { url: new URL(`../app/${specifier.slice(2)}${/\.(vue|css)$/.test(specifier) ? '' : '.ts'}`, import.meta.url).href, shortCircuit: true }
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts') && !specifier.endsWith('.ts')) return next(specifier + '.ts', context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.endsWith('/features/characters/CharacterBuilder.vue')) return { format: 'module', source: `import {h} from 'vue'; export default {render(){return h('div', {class:'mounted-builder'}, 'Character editor')}}`, shortCircuit: true }
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true }
    let source
    if (url.endsWith('.vue')) {
      const { descriptor } = parse(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url) })
      source = `import { computed, shallowRef, watch, onMounted, onBeforeUnmount, useTemplateRef, nextTick } from 'vue';\nconst useRoute = () => globalThis.__identityRoute; const navigateTo = (...args) => globalThis.__identityNavigate(...args);\n` + compileScript(descriptor, { id: url, inlineTemplate: true }).content
    } else if (url.endsWith('.ts')) source = readFileSync(fileURLToPath(url), 'utf8')
    else return next(url, context)
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
  },
})
const element = (type, text = '') => markRaw({ type, text, children: [], props: {}, parent: null, checked: false, value: '', listeners: {},
  addEventListener(type, listener) { this.listeners[type] = listener }, removeEventListener(type) { delete this.listeners[type] },
  setAttribute(key, value) { this.props[key] = value }, removeAttribute(key) { delete this.props[key] } })
const renderer = createRenderer({
  createElement: type => element(type), createText: text => element('#text', text), createComment: text => element('#comment', text),
  setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text; el.children = [] },
  patchProp: (el, key, _old, value) => { el.props[key] = value; if (key === 'value') el.value = value },
  insert(el, parent, anchor = null) { if (el.parent) this.remove(el); const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, el); el.parent = parent },
  remove(el) { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null },
  parentNode: el => el.parent, nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})
const all = el => [el, ...el.children.flatMap(all)]
const text = el => el.type === '#comment' ? '' : [el.text, ...el.children.map(text)].join('')
const settle = async () => { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick() } }
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const initial = () => ({ status: 'not_started', mode: 'mock', provider: 'mock', emulatedProvider: 'kycaid', sessionId: null, approvedAt: null, canStart: true, canCreateReal: false, isMock: true })
const waiting = () => ({ ...initial(), status: 'pending', sessionId: 'mock-session-a', canStart: false })
const approved = () => ({ ...waiting(), status: 'approved', approvedAt: 12345, canCreateReal: true })
const { useWorkspaceStore } = await import('../app/stores/workspace.ts')
const { useIdentityStore } = await import('../app/stores/identity.ts')
const { useCharactersStore } = await import('../app/stores/characters.ts')
const { createMutationRequests } = await import('../app/shared/persistence/mutationRequests.ts')
const { default: Panel } = await import('../app/features/identity/IdentityVerificationPanel.vue')
const { default: CreatePage } = await import('../app/pages/characters/new.vue')
const { default: CharacterPage } = await import('../app/pages/characters/[id].vue')
const { providePreferences } = await import('../app/shared/i18n/useLocale.ts')
const originalFetch = globalThis.fetch
globalThis.fetch = () => { throw new Error('Unexpected external request') }
try {
  const pinia = createPinia(); setActivePinia(pinia)
  const workspace = useWorkspaceStore(), identity = useIdentityStore(), characters = useCharactersStore()
  await identity.load(); assert.equal(identity.canCreateReal, false)
  await identity.start(); assert.equal(identity.verification.status, 'pending')
  await identity.completeMock(); assert.equal(identity.canCreateReal, true)
  const demoId = identity.verification.sessionId
  await identity.load(); assert.equal(identity.verification.sessionId, demoId)
  workspace.sessionVersion++; assert.equal(identity.verification, null)
  workspace.live = true; workspace.userId = 'owner-a'
  let response = async () => ({ verification: initial() })
  const calls = []
  workspace.request = async (path, options) => { calls.push({ path, options: structuredClone(options) }); return response(path, options) }
  const mutations = createMutationRequests(workspace.request)
  workspace.mutate = mutations.run; workspace.hasPendingMutation = mutations.has; workspace.forgetMutation = mutations.forget
  await identity.load(); assert.equal(identity.canCreateReal, false)
  const pendingStart = deferred(); response = () => pendingStart.promise
  const firstStart = identity.start(), secondStart = identity.start()
  await settle()
  assert.equal(calls.filter(c => c.path.endsWith('/sessions')).length, 1, JSON.stringify({calls,error:identity.error,busy:identity.busy,live:workspace.live}))
  pendingStart.resolve({ verification: waiting() }); await Promise.all([firstStart, secondStart])
  assert.equal(identity.verification.sessionId, 'mock-session-a')
  assert.deepEqual(Object.keys(calls.at(-1).options.body), ['clientMutationId'])
  response = async () => { throw new Error('Response lost') }
  await identity.completeMock(); assert.equal(identity.canCreateReal, false); assert.equal(identity.error, 'Response lost')
  const lost = calls.at(-1)
  response = async () => ({ verification: approved() })
  await identity.completeMock(); assert.deepEqual(calls.at(-1), lost)
  assert.equal(identity.canCreateReal, true)

  // Reconcile an uncertain Start through GET, then retry a rejected attempt once.
  identity.reset(); mutations.clear()
  let recoveredState = initial(), attempts = 0, lostStartMutation
  response = async (path, options) => {
    if (path === '/api/identity/verification') return { verification: recoveredState }
    if (path.endsWith('/sessions')) {
      const mutationId = options.body.clientMutationId
      // Server replay returns the account's latest state for the original mutation.
      if (mutationId === lostStartMutation) return { verification: recoveredState }
      attempts++
      recoveredState = { ...waiting(), sessionId: `recovered-session-${attempts}` }
      if (attempts === 1) { lostStartMutation = mutationId; throw new Error('Start response lost') }
      return { verification: recoveredState }
    }
    if (path.endsWith('/mock-complete')) {
      recoveredState = { ...recoveredState, status: 'rejected', canStart: true }
      return { verification: recoveredState }
    }
    throw new Error(`Unexpected request: ${path}`)
  }
  await identity.load()
  assert.equal(await identity.start(), false)
  assert.equal(identity.error, 'Start response lost')
  await identity.load(); assert.equal(identity.verification.status, 'pending')
  await identity.completeMock(); assert.equal(identity.verification.status, 'rejected')
  await identity.start()
  assert.equal(identity.verification.status, 'pending', 'The first retry after a recovered rejected attempt starts a new session')
  assert.equal(identity.verification.sessionId, 'recovered-session-2')
  assert.equal(attempts, 2)
  assert.notEqual(calls.at(-1).options.body.clientMutationId, lostStartMutation)

  const stale = deferred(); response = () => stale.promise
  const oldLoad = identity.load()
  workspace.sessionVersion++; workspace.userId = 'owner-b'
  assert.equal(identity.canCreateReal, false)
  response = async () => ({ verification: initial() })
  await identity.load()
  response = async () => { throw new Error('New account Start response lost') }
  await identity.start()
  const newAccountStart = calls.at(-1)
  stale.resolve({ verification: approved() }); await oldLoad
  assert.equal(identity.canCreateReal, false, 'A late response cannot verify another account')
  const beforeInvalidComplete = calls.length
  await identity.completeMock(); assert.equal(calls.length, beforeInvalidComplete)
  response = async () => ({ verification: waiting() })
  await identity.start()
  assert.deepEqual(calls.at(-1), newAccountStart, 'A stale GET cannot discard another account’s pending Start retry')
  characters.hydrateLive([])
  response = async () => { throw new Error('Create response lost') }
  await assert.rejects(characters.createAsync('character:create', { kind: 'real' }))
  const lostCreate = calls.at(-1)
  assert.equal(characters.pendingCreateKind(), 'real')
  await assert.rejects(characters.createAsync('character:create', { kind: 'ai', aiDeclarationAccepted: true }), /previous character creation/)
  assert.equal(calls.at(-1), lostCreate)
  const created = { kind: 'real', provenance: 'real_person', id: lostCreate.options.body.id, name: '', handle: '',
    face: { photos: {}, notes: '', approved: false }, body: { photos: {}, notes: '', approved: false },
    sheetUrl: null, savedAt: null, revision: 0, storageRevision: 1, createdAt: 1 }
  response = async () => ({ character: created })
  await characters.createAsync('character:create', { kind: 'real' }); assert.deepEqual(calls.at(-1), lostCreate)
  assert.equal(characters.items.length, 1); assert.equal(characters.pendingCreateKind(), undefined)
  await assert.rejects(characters.createAsync('character:create', { kind: 'ai' }), /Confirm/)
  console.log('PASS: account approval reuse, recovered Start rejection retry, exact completion retry, duplicate-start guard, stale-session isolation and cross-kind creation retry guard')

  globalThis.__identityRoute = reactive({ query: { project: 'return-project', node: 'return-node', end: '3' } })
  const navigations = []
  globalThis.__identityNavigate = async value => { navigations.push(value) }
  let state = initial(), creates = 0
  identity.reset()
  response = async (path, options) => {
    if (path === '/api/characters') {
      creates++; return { character: { ...created, id: `ui-character-${creates}`, kind: options.body.kind, provenance: options.body.kind === 'ai' ? 'declared_ai' : 'real_person' } }
    }
    if (path.endsWith('mock-complete')) state = approved()
    else if (path.endsWith('/sessions')) state = waiting()
    return { verification: state }
  }
  const locale = shallowRef('en'), root = element('root')
  const makeApp = component => {
    const app = renderer.createApp({ setup() { providePreferences(locale, shallowRef('light')); return () => h(component) } })
    app.use(pinia); app.component('NuxtLink', { props: ['to'], setup(_props, { slots }) { return () => h('a', slots.default?.()) } })
    return app
  }
  const app = makeApp(CreatePage); app.mount(root); await settle()
  const button = name => all(root).find(el => el.type === 'button' && text(el).trim() === name)
  const choice = name => all(root).find(el => el.type === 'button' && text(el).startsWith(name))
  assert.ok(!all(root).some(el => el.type === 'input' && el.props.type === 'file'))
  await choice('Real person').props.onClick(); await settle()
  assert.equal(button('Continue').props.disabled, true)
  await button('Start test verification').props.onClick(); await settle()
  await button('Complete test verification').props.onClick(); await settle()
  assert.equal(creates, 0, 'Approval does not automatically create a character')
  assert.equal(button('Continue').props.disabled, false)
  assert.match(text(root), /No identity documents or selfie are collected/)
  await button('Continue').props.onClick(); await settle()
  assert.equal(creates, 1)
  assert.deepEqual(navigations.at(-1), { path: '/characters/ui-character-1', query: globalThis.__identityRoute.query })
  app.unmount()

  const secondRoot = element('root'), app2 = makeApp(CreatePage)
  app2.mount(secondRoot); await settle()
  const secondButton = name => all(secondRoot).find(el => el.type === 'button' && text(el).trim() === name)
  const real = all(secondRoot).find(el => el.type === 'button' && text(el).startsWith('Real person'))
  await real.props.onClick(); await settle()
  assert.equal(secondButton('Start test verification'), undefined)
  assert.equal(secondButton('Continue').props.disabled, false)
  const ai = all(secondRoot).find(el => el.type === 'button' && text(el).startsWith('AI character'))
  await ai.props.onClick(); await settle(); assert.equal(secondButton('Continue').props.disabled, true)
  const checkbox = all(secondRoot).find(el => el.type === 'input' && el.props.type === 'checkbox')
  checkbox.checked = true; checkbox.listeners.change(); await settle()
  assert.equal(secondButton('Continue').props.disabled, false)
  await secondButton('Continue').props.onClick(); await settle()
  assert.equal(calls.filter(c => c.path === '/api/characters').at(-1).options.body.aiDeclarationAccepted, true)
  assert.equal(calls.filter(c => c.path === '/api/characters').at(-1).options.body.kind, 'ai')
  app2.unmount()

  const panelRoot = element('root')
  state = { ...approved(), mode: 'unavailable', canCreateReal: false, canStart: false }; identity.reset()
  const app3 = makeApp(Panel); app3.mount(panelRoot); await settle()
  assert.match(text(panelRoot), /unavailable in this environment/)
  assert.ok(!all(panelRoot).some(el => el.type === 'button' && text(el).includes('Complete test')))
  state = { ...initial(), status: 'rejected' }; await identity.load(); await settle()
  assert.match(text(panelRoot), /not approved/); assert.match(text(panelRoot), /Try verification again/)
  locale.value = 'uk'; await settle()
  assert.match(text(panelRoot), /Повторити перевірку/); assert.match(text(panelRoot), /Документи та селфі не потрібні/)
  app3.unmount()
  // The route does not mount any photo/editor controls for an unverified legacy real character.
  const legacy = { ...created, id: 'legacy-person' }; delete legacy.kind; delete legacy.provenance
  characters.items.push(legacy)
  globalThis.__identityRoute.params = { id: legacy.id }
  state = initial(); identity.reset(); locale.value = 'en'
  const gateRoot = element('root'), gate = makeApp(CharacterPage)
  gate.mount(gateRoot); await settle()
  assert.ok(!text(gateRoot).includes('Character editor'))
  assert.match(text(gateRoot), /Start test verification/)
  state = approved(); await identity.load(); await settle()
  assert.match(text(gateRoot), /Character editor/)
  identity.reset(); state = initial(); characters.find(legacy.id).kind = 'ai'; await settle()
  assert.match(text(gateRoot), /Character editor/, 'The AI editor does not require account KYC')
  gate.unmount(); characters.resetPrivate()
  console.log('PASS: mounted real/AI choice, explicit completion/Continue, approval reuse, declaration, return context, unavailable/rejected states and Ukrainian copy')
} finally { globalThis.fetch = originalFetch; delete globalThis.__identityRoute; delete globalThis.__identityNavigate }
