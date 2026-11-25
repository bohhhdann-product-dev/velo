// Mount the actual entrance, workspace gate and legal form in an in-memory Vue
// host. Clerk, store persistence and transport are synthetic; no browser, real
// account, network request or legal confirmation is used.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import { createRenderer, h, markRaw, nextTick, reactive, shallowRef } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

const substitutions = new Map([
  ['@clerk/nuxt/components', 'clerk-components'],
  ['@clerk/nuxt/composables', 'clerk-auth'],
  ['~/stores/workspace', 'workspace'],
  ['~/stores/studio', 'studio'],
  ['~/stores/characters', 'characters'],
  ['~/shared/persistence/recovery', 'recovery'],
])
registerHooks({
  resolve(specifier, context, next) {
    if (substitutions.has(specifier)) return { url: `vela-onboarding:${substitutions.get(specifier)}`, shortCircuit: true }
    if (specifier.startsWith('~/') || specifier.endsWith('.vue')) {
      let url = specifier.startsWith('~/')
        ? new URL(`../app/${specifier.slice(2)}`, import.meta.url).href
        : new URL(specifier, context.parentURL).href
      if (!existsSync(fileURLToPath(url)) && existsSync(fileURLToPath(`${url}.ts`))) url += '.ts'
      return { url, shortCircuit: true }
    }
    return next(specifier, context.parentURL?.startsWith('vela-onboarding:')
      ? { ...context, parentURL: import.meta.url } : context)
  },
  load(url, context, next) {
    if (url === 'vela-onboarding:clerk-components') return { format: 'module', shortCircuit: true, source: `
      import { h } from 'vue';
      const form = kind => ({ props: ['signInUrl', 'signUpUrl', 'forceRedirectUrl'],
        setup(props) { return () => h('section', { 'data-clerk': kind, 'data-redirect': props.forceRedirectUrl },
          [h('a', { href: props.signInUrl || props.signUpUrl }, 'Switch authentication form')]); } });
      export const SignIn = form('sign-in'), SignUp = form('sign-up');
      export const UserButton = { render() { return h('button', 'Synthetic account'); } };
    ` }
    if (url === 'vela-onboarding:clerk-auth') return { format: 'module', shortCircuit: true,
      source: 'export const useAuth = () => globalThis.__velaOnboarding.auth;' }
    for (const [name, exportName] of [['workspace', 'useWorkspaceStore'], ['studio', 'useStudioStore'], ['characters', 'useCharactersStore']]) {
      if (url === `vela-onboarding:${name}`) return { format: 'module', shortCircuit: true,
        source: `export const ${exportName} = () => globalThis.__velaOnboarding.${name};` }
    }
    if (url === 'vela-onboarding:recovery') return { format: 'module', shortCircuit: true,
      source: 'export const createDraftRecovery = () => ({ list: () => [], clearUser: () => {} });' }
    if (url.endsWith('/RecoveryNotice.vue') || url.endsWith('/DisplayPreferences.vue') || url.endsWith('.css')) return { format: 'module', shortCircuit: true,
      source: 'export default { render() { return null; } };' }
    if (!url.endsWith('.vue')) return next(url, context)
    const filename = fileURLToPath(url)
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
    const script = compileScript(descriptor, { id: url, inlineTemplate: true })
    const names = ['shallowRef', 'ref', 'computed', 'watch', 'onMounted', 'onBeforeUnmount']
      .filter(name => !script.imports[name])
    const autoImports = `import { ${names.join(', ')} } from 'vue';
      const useRouter = () => globalThis.__velaOnboarding.router;\n`
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(autoImports + script.content, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText }
  },
})

let focused
function element(tag, text = '') {
  return markRaw({ tag, tagName: tag.toUpperCase(), type: tag === 'input' ? 'text' : tag,
    text, children: [], props: {}, listeners: {}, parent: null, value: '', checked: false,
    focus() { focused = this },
    addEventListener(name, listener) { (this.listeners[name] ??= []).push(listener) },
    removeEventListener(name, listener) { this.listeners[name] = this.listeners[name]?.filter(item => item !== listener) },
    dispatchEvent(event) { for (const listener of this.listeners[event.type] ?? []) listener(event) },
  })
}
const renderer = createRenderer({
  createElement: tag => element(tag), createText: text => element('#text', text), createComment: text => element('#comment', text),
  setText: (node, text) => { node.text = text },
  setElementText: (node, text) => { node.text = text; node.children = [] },
  patchProp(node, key, _old, value) {
    node.props[key] = value
    if (key === 'value') { node.value = value; node._value = value }
    if (['type', 'checked'].includes(key)) node[key] = value
  },
  insert(node, parent, anchor = null) {
    if (node.parent) this.remove(node)
    const index = anchor ? parent.children.indexOf(anchor) : -1
    parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
    node.parent = parent
  },
  remove(node) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null },
  parentNode: node => node.parent,
  nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
})
const root = element('root')
const all = (node = root) => [node, ...node.children.flatMap(child => all(child))]
const content = (node = root) => node.tag === '#comment' ? '' : node.text + node.children.map(content).join('')
function one(predicate, label) {
  const matches = all().filter(predicate)
  assert.equal(matches.length, 1, `Expected one ${label}`)
  return matches[0]
}
const button = label => one(node => node.tag === 'button' && content(node).trim() === label, label)
const checkbox = () => one(node => node.type === 'checkbox', 'confirmation checkbox')
const form = () => one(node => node.tag === 'form', 'legal form')
const clerk = () => one(node => node.props['data-clerk'], 'Clerk form')
async function flush() { await nextTick(); await new Promise(resolve => setImmediate(resolve)); await nextTick() }
async function check(value) {
  const node = checkbox()
  assert.equal(node.props.disabled, false)
  node.checked = value
  node.dispatchEvent({ type: 'change', target: node })
  await flush()
}
function submit() { return form().props.onSubmit({ preventDefault() {} }) }
function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const release = (hash = 'a'.repeat(64), required = true) => ({
  required, mode: 'draft_acknowledgement', acceptedAt: required ? null : '2026-11-24T00:00:00.000Z',
  release: { version: 'synthetic-draft', contentHash: hash, status: 'draft', effectiveAt: null,
    locale: 'en', statement: 'I acknowledge this synthetic draft.',
    documents: [{ id: 'terms', title: 'Terms', path: '/terms' }] },
})

const auth = { isLoaded: shallowRef(false), isSignedIn: shallowRef(false), userId: shallowRef(null),
  sessionId: shallowRef(null), getToken: shallowRef(async () => { throw new Error('No real credentials are available') }) }
const requests = []
let respond = async () => { throw new Error('Unexpected synthetic request') }
const workspace = reactive({ live: true, userId: null, sessionVersion: 0,
  disconnect() { this.userId = null; this.sessionVersion++ },
  connect(id) { this.userId = id; this.sessionVersion++ },
  request(path, options) {
    const request = { user: workspace.userId, path, options }
    requests.push(request)
    return respond(request)
  },
})
const studio = reactive({ saveStates: {}, projects: [],
  resetPrivate() { this.projects = [] }, hydrateLive(projects) { this.projects = projects },
})
const characters = reactive({ saveStates: {}, people: [],
  resetPrivate() { this.people = [] }, hydrateLive(people) { this.people = people },
})
const router = createRouter({ history: createMemoryHistory(),
  routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
await router.push('/integrations?tab=mcp')
const globals = { __velaOnboarding: { auth, workspace, studio, characters, router },
  window: { addEventListener() {}, removeEventListener() {}, location: { reload() { throw new Error('Reload is not used in this test') } } },
  document: { get activeElement() { return focused } },
  fetch: async () => { throw new Error('Network is disabled in the mounted onboarding test') },
}
const previous = Object.entries(globals).map(([key]) => [key, Object.getOwnPropertyDescriptor(globalThis, key)])
for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
let app
try {
  const { default: WorkspaceGate } = await import('../app/features/workspace/WorkspaceGate.vue')
  app = renderer.createApp({ render: () => h(WorkspaceGate, null, { default: () => h('main', { 'data-private': true }, 'Private workspace') }) })
  app.component('NuxtLink', { props: ['to'], render() { return h('a', { ...this.$attrs, href: this.to }, this.$slots.default?.()) } })
  app.mount(root)
  await flush()
  assert.match(content(), /Opening your studio/)
  assert.equal(requests.length, 0)
  auth.isLoaded.value = true
  await flush()
  assert.equal(clerk().props['data-clerk'], 'sign-in')
  assert.equal(clerk().props['data-redirect'], '/integrations?tab=mcp')
  await router.push(clerk().children[0].props.href)
  await flush()
  assert.equal(clerk().props['data-clerk'], 'sign-up')
  assert.equal(clerk().children[0].props.href, '/integrations?tab=mcp')
  assert.equal(clerk().props['data-redirect'], '/integrations?tab=mcp')
  await router.push('/characters/new?project=project%201&node=generator&end=2&tag=a&tag=b&auth=sign-up#/verify-email-address')
  await flush()
  const destination = '/characters/new?project=project+1&node=generator&end=2&tag=a&tag=b'
  assert.equal(clerk().props['data-redirect'], destination, 'Character return context and repeated query values survive auth; Clerk hash does not')
  await router.push(clerk().children[0].props.href)
  await flush()
  assert.equal(clerk().props['data-clerk'], 'sign-in')
  assert.equal(clerk().children[0].props.href, `${destination}&auth=sign-up`)
  assert.equal(requests.length, 0, 'Signed-out routing never loads private data')

  const firstLegal = deferred()
  respond = request => {
    assert.equal(request.path, '/api/legal/acceptance')
    return firstLegal.promise
  }
  auth.userId.value = 'synthetic-a'; auth.sessionId.value = 'session-a'; auth.isSignedIn.value = true
  await flush()
  assert.match(content(), /Loading your workspace/)
  assert.equal(requests.length, 1)
  firstLegal.resolve(release())
  await flush()
  assert.match(content(), /Review the draft policies/)
  assert.equal(focused, one(node => node.props.id === 'acceptance-title', 'review heading'))
  assert.equal(button('Acknowledge draft and continue').props.disabled, true)
  await submit()
  await flush()
  assert.equal(requests.length, 1, 'Unconfirmed form submission never writes')
  assert.match(content(), /Select the checkbox/)
  assert.ok(all().filter(node => node.tag === 'a' && node.props.target === '_blank').every(node => node.props.rel === 'noopener noreferrer'))

  const failedConfirmation = deferred()
  respond = request => {
    assert.equal(request.options?.method, 'POST')
    return failedConfirmation.promise
  }
  await check(true)
  const failed = submit()
  await flush()
  assert.equal(button('Saving…').props.disabled, true)
  assert.equal(checkbox().props.disabled, true)
  await submit()
  assert.equal(requests.length, 2, 'Repeated submit during pending confirmation cannot write twice')
  failedConfirmation.reject(new Error('Synthetic connection lost'))
  await failed
  await flush()
  assert.match(content(), /Synthetic connection lost/)
  assert.equal(checkbox().checked, true)
  assert.equal(button('Acknowledge draft and continue').props.disabled, false)

  const nextHash = 'b'.repeat(64)
  respond = async request => {
    if (request.options?.method === 'POST') throw Object.assign(new Error('Synthetic new release'), { status: 409 })
    assert.equal(request.path, '/api/legal/acceptance')
    return release(nextHash)
  }
  await submit()
  await flush()
  assert.match(content(), /The documents have changed/)
  assert.equal(checkbox().checked, false, 'A stale release requires a fresh checkbox')
  assert.equal(focused, one(node => node.props.id === 'acceptance-title', 'new release heading'))
  assert.equal(requests.filter(request => request.path !== '/api/legal/acceptance').length, 0)

  const oldConfirmation = deferred()
  const accountBLegal = deferred()
  respond = request => request.options?.method === 'POST' ? oldConfirmation.promise : accountBLegal.promise
  await check(true)
  const oldSubmit = submit()
  await flush()
  auth.userId.value = 'synthetic-b'
  await flush()
  oldConfirmation.resolve(release(nextHash, false))
  await oldSubmit
  await flush()
  assert.match(content(), /Loading your workspace/)
  assert.equal(requests.filter(request => request.path !== '/api/legal/acceptance').length, 0, 'Old account confirmation cannot open or hydrate a new account')
  accountBLegal.resolve(release(nextHash))
  await flush()
  assert.equal(checkbox().checked, false)

  const oldBootstrap = deferred()
  respond = async request => {
    if (request.path === '/api/legal/acceptance') return release(nextHash, false)
    if (request.path === '/api/bootstrap') return oldBootstrap.promise
    if (request.path === '/api/assets') return { assets: [] }
    if (request.path === '/api/characters') return { characters: [] }
    throw new Error('Unexpected synthetic request')
  }
  await check(true)
  await submit()
  await flush()
  assert.match(content(), /Loading your workspace/)
  respond = async request => {
    if (request.path === '/api/legal/acceptance') return release(nextHash, false)
    if (request.path === '/api/bootstrap') return { user: { id: 'synthetic-c' }, projects: [{ id: 'c-project' }], generations: [] }
    if (request.path === '/api/assets') return { assets: [] }
    if (request.path === '/api/characters') return { characters: [{ id: 'c-character' }] }
    throw new Error('Unexpected synthetic request')
  }
  auth.userId.value = 'synthetic-c'
  await flush()
  assert.match(content(), /Private workspace/)
  oldBootstrap.resolve({ user: { id: 'synthetic-b' }, projects: [{ id: 'b-project' }], generations: [] })
  await flush()
  assert.deepEqual(studio.projects, [{ id: 'c-project' }], 'Late bootstrap cannot overwrite the current account')
  assert.deepEqual(characters.people, [{ id: 'c-character' }])
  auth.isSignedIn.value = false
  await flush()
  assert.ok(clerk())
  assert.deepEqual(studio.projects, [])
  assert.deepEqual(characters.people, [])
  console.log('PASS: mounted auth query navigation, legal focus, pending/error/retry, stale release, account switching and private-data isolation')
} finally {
  app?.unmount()
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
}
