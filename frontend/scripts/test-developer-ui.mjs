// Exercise the actual page/components with an in-memory Vue host, like test-studio-prompt.
// Only Nuxt routing, the workspace transport and the modal shell are substituted.
// There is no browser, network, real clipboard, account or credential in this test.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import { createRenderer, h, markRaw, nextTick, reactive } from 'vue'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '~/stores/workspace') return { url: 'vela-test:workspace', shortCircuit: true }
    if (specifier.startsWith('~/') || specifier.endsWith('.vue')) {
      let url = specifier.startsWith('~/')
        ? new URL(`../app/${specifier.slice(2)}`, import.meta.url).href
        : new URL(specifier, context.parentURL).href
      if (!existsSync(fileURLToPath(url)) && existsSync(fileURLToPath(`${url}.ts`))) url += '.ts'
      return { url, shortCircuit: true }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'vela-test:workspace') return { format: 'module', shortCircuit: true,
      source: 'export const useWorkspaceStore = () => globalThis.__velaDeveloperUiWorkspace;' }
    if (url.endsWith('/VModal.vue')) return { format: 'module', shortCircuit: true, source: `
      import { h, watch, nextTick } from 'vue';
      export default { props: ['open', 'title', 'initialFocus'], emits: ['closeAutoFocus'], setup(props, { emit, slots }) {
        watch(() => props.open, async (open, previous) => {
          await nextTick();
          if (open) document.getElementById(props.initialFocus)?.focus();
          else if (previous) emit('closeAutoFocus', { defaultPrevented: false, preventDefault() { this.defaultPrevented = true } });
        });
        return () => props.open ? h('section', { 'data-modal': props.title }, [h('h2', props.title), slots.default?.()]) : null;
      } };
    ` }
    if (!url.endsWith('.vue')) return next(url, context)
    const filename = fileURLToPath(url)
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
    const script = compileScript(descriptor, { id: url, inlineTemplate: true })
    const autoImports = `import { shallowRef, ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
      const useHead = () => {}; const useRoute = () => globalThis.__velaDeveloperUiRoute;\n`
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(autoImports + script.content, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText }
  },
})

// Native v-model directives attach listeners themselves. Keep those real: the host
// supplies just the element properties/events they need, not a replacement v-model.
let focused
function element(tag, text = '') {
  return markRaw({ tag, tagName: tag.toUpperCase(), type: tag === 'input' ? 'text' : tag,
    text, children: [], props: {}, listeners: {}, parent: null, value: '', checked: false,
    selected: false, multiple: false, selectedIndex: -1,
    get options() { return this.children.filter(child => child.tag === 'option') },
    get isConnected() { return this.getRootNode() === root },
    getRootNode() { let node = this; while (node.parent) node = node.parent; return node },
    focus() { focused = this },
    matches(selector) { assert.equal(selector, ':disabled'); return Boolean(this.props.disabled) },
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
    if (['type', 'checked', 'selected', 'multiple'].includes(key)) node[key] = value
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
function all(node = root) { return [node, ...node.children.flatMap(child => all(child))] }
function content(node = root) { return node.tag === '#comment' ? '' : node.text + node.children.map(content).join('') }
function matching(predicate, node = root) { return all(node).filter(predicate) }
function one(predicate, label, node = root) {
  const matches = matching(predicate, node)
  assert.equal(matches.length, 1, `Expected one ${label}`)
  return matches[0]
}
const button = (label, node = root) => one(el => el.tag === 'button' && content(el).trim() === label, `button ${label}`, node)
const labelled = label => one(el => el.props['aria-label'] === label, label)
const field = id => one(el => el.props.id === id, id)
const secretFields = () => matching(el => el.props['aria-label'] === 'New API key')
async function flush() { await nextTick(); await new Promise(resolve => setImmediate(resolve)); await nextTick() }
async function click(node) {
  assert.ok(node && !node.props.disabled, 'The requested control is enabled')
  node.focus()
  const event = { target: node, defaultPrevented: false, stopPropagation() {}, preventDefault() { this.defaultPrevented = true } }
  await node.props.onClick?.(event)
  if (node.tag === 'button' && node.props.type === 'submit' && !event.defaultPrevented) {
    let form = node.parent
    while (form && form.tag !== 'form') form = form.parent
    assert.ok(form, 'Submit button belongs to a rendered form')
    await form.props.onSubmit(event)
  }
  await flush()
}
async function input(node, value) { node.value = value; node.dispatchEvent({ type: 'input', target: node }); await flush() }
async function check(node, checked) { node.checked = checked; node.dispatchEvent({ type: 'change', target: node }); await flush() }
async function select(node, value) {
  for (const option of node.options) option.selected = option.value === value
  node.dispatchEvent({ type: 'change', target: node }); await flush()
}

const id = '00000000-0000-4000-8000-000000000001'
const token = `vela_pat_${id}_${'s'.repeat(43)}`
const setup = { apiOrigin: 'http://127.0.0.1:3457', apiBaseUrl: 'http://127.0.0.1:3457/api/v1',
  mcp: { command: '/synthetic/node', args: ['/synthetic/vela-mcp/src/index.mjs'], transport: 'stdio' } }
const requests = []
const copies = []
let credential
let setupUnavailable = false
let loseCreateResponse = false
let additionalCredentials = []
const workspace = reactive({ live: true, sessionVersion: 1,
  request: async (path, options) => {
    requests.push({ path, options: options ? structuredClone(options) : undefined })
    if (path === '/api/developer/setup' && !options?.method) {
      if (setupUnavailable) throw Object.assign(new Error('Synthetic setup unavailable'), { status: 503 })
      return setup
    }
    if (path === '/api/developer/credentials' && !options?.method) return { credentials: [...(credential ? [credential] : []), ...additionalCredentials] }
    if (path === '/api/developer/credentials' && options?.method === 'POST') {
      credential = { id, name: options.body.name, scopes: [...options.body.scopes],
        createdAt: '2026-11-24T00:00:00.000Z', expiresAt: '2099-11-24T00:00:00.000Z', revokedAt: null, lastUsedAt: null }
      if (loseCreateResponse) throw new TypeError('Synthetic lost creation response')
      return { token, credential }
    }
    if (path === `/api/developer/credentials/${id}` && options?.method === 'DELETE') return { revoked: true, id }
    throw new Error('Unexpected synthetic workspace request')
  },
})
const route = reactive({ path: '/integrations', query: {} })
const globals = { __velaDeveloperUiWorkspace: workspace, __velaDeveloperUiRoute: route,
  document: { get activeElement() { return focused }, getElementById: id => matching(el => el.props.id === id)[0] ?? null },
  navigator: { clipboard: { writeText: async value => { copies.push(value) } } },
  fetch: async () => { throw new Error('Network is disabled in the mounted developer UI test') },
  Document: class {}, ShadowRoot: class {},
}
const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
let app
try {
  const { default: Integrations } = await import('../app/pages/integrations.vue')
  function mountPage() {
    app = renderer.createApp({ render: () => h(Integrations) })
    app.component('NuxtLink', { props: ['to'], render() {
      return h('a', { ...this.$attrs, href: this.to, onClick: () => {
        const url = new URL(this.to, setup.apiOrigin)
        route.path = url.pathname; route.query = Object.fromEntries(url.searchParams)
      } }, this.$slots.default?.())
    } })
    app.mount(root)
  }
  mountPage()
  await flush()
  assert.match(content(), /No API keys yet/)
  assert.equal(secretFields().length, 0)

  await click(button('Create key'))
  assert.equal(focused, field('credential-name'), 'The modal initially focuses its name field')
  const createOpener = button('Create key', one(el => el.props.class === 'key-actions', 'key actions'))
  await click(button('Cancel'))
  assert.equal(focused, createOpener, 'Cancelling restores focus to the actual opener')
  await click(createOpener)
  const form = one(el => el.tag === 'form', 'create form')
  await input(field('credential-name'), '  Reporting key  ')
  await select(field('credential-expiry'), 7)
  await check(one(el => el.type === 'checkbox' && el.value === 'models:read', 'Models permission'), false)
  await check(one(el => el.type === 'checkbox' && el.value === 'balance:read', 'Balance permission'), true)
  await click(button('Create key', form))
  const posts = requests.filter(request => request.options?.method === 'POST')
  assert.equal(posts.length, 1, 'The real form submits once through the page and credential controller')
  assert.deepEqual(posts[0].options.body, { name: 'Reporting key', expiresInDays: 7, scopes: ['projects:read', 'balance:read'] })
  assert.equal(matching(el => el.tag === 'form').length, 0, 'Successful creation closes the form')
  assert.equal(focused, field('key-created-title'), 'Successful creation focuses the one-time-key heading')
  const row = one(el => el.tag === 'tr' && content(el).includes('Reporting key'), 'credential metadata row')
  assert.match(content(row), /Token balance, Projects/)
  assert.match(content(row), /Active/)
  assert.match(content(row), /Not used yet/)
  assert.equal(labelled('New API key').props.type, 'password')
  assert.equal(labelled('New API key').value, token)
  assert.equal(content().includes(token), false, 'The one-time key is masked, not rendered as page text')
  await click(labelled('Reveal key'))
  assert.equal(labelled('New API key').props.type, 'text')
  await click(labelled('Hide key'))
  await click(labelled('Copy API key'))
  assert.equal(copies.at(-1), token, 'The actual copy handler writes only to the synthetic clipboard')

  await click(one(el => el.tag === 'a' && el.props.href === '/integrations?tab=mcp', 'MCP navigation'))
  const preview = labelled('Claude Desktop configuration preview with hidden secret')
  assert.match(content(), /Configuration ready for Claude Desktop/)
  assert.match(content(preview), /YOUR_PRIVATE_VELA_KEY/)
  assert.equal(content(preview).includes(token), false)
  await click(button('Copy config'))
  const config = JSON.parse(copies.at(-1))
  assert.deepEqual(config.mcpServers.vela, { command: setup.mcp.command, args: setup.mcp.args,
    env: { VELA_API_URL: setup.apiOrigin, VELA_API_TOKEN: token } })
  await check(one(el => el.type === 'radio' && el.value === 'codex', 'Codex client'), true)
  assert.match(content(labelled('ChatGPT / Codex configuration preview with hidden secret')), /\[mcp_servers\.vela\]/)
  assert.equal(content().includes(token), false, 'Changing the client keeps both previews secret-free')

  await click(button('Done — hide key'))
  assert.equal(secretFields().length, 0)
  assert.equal(matching(el => el.props['aria-label'] === 'Copy API key').length, 0)
  assert.equal(matching(el => el.tag === 'button' && content(el).trim() === 'Copy config').length, 0)
  assert.equal(matching(el => el.tag === 'pre').length, 0, 'Dismissing removes the private configuration too')
  assert.ok(button('Create connection key'))
  assert.equal(requests.filter(request => request.options?.method === 'POST').length, 1)

  await click(one(el => el.tag === 'a' && el.props.href === '/integrations', 'API navigation'))
  await click(labelled('Revoke Reporting key'))
  assert.equal(requests.filter(request => request.options?.method === 'DELETE').length, 0, 'Revocation requires the confirmation action')
  assert.ok(one(el => el.props['data-modal'] === 'Revoke this key?', 'revoke confirmation'))
  await click(button('Revoke key'))
  assert.deepEqual(requests.filter(request => request.options?.method === 'DELETE').map(request => request.path), [`/api/developer/credentials/${id}`])
  assert.match(content(one(el => el.tag === 'tr' && content(el).includes('Reporting key'), 'revoked row')), /Revoked/)
  assert.equal(matching(el => el.props['aria-label'] === 'Revoke Reporting key').length, 0)
  assert.equal(matching(el => el.props['data-modal'] === 'Revoke this key?').length, 0)
  assert.equal(focused, field('keys-title'), 'Revocation focuses the key list after removing its action')

  // A broken local MCP adapter must not hide credentials or prevent emergency revoke.
  app.unmount()
  setupUnavailable = true
  credential = { ...credential, revokedAt: null }
  mountPage()
  await flush()
  assert.equal(secretFields().length, 0, 'A fresh page cannot retrieve a one-time secret')
  assert.match(content(one(el => el.tag === 'tr' && content(el).includes('Reporting key'), 'key with unavailable setup')), /Active/)
  await click(labelled('Revoke Reporting key'))
  await click(button('Revoke key'))
  assert.equal(requests.filter(request => request.options?.method === 'DELETE').length, 2,
    'Setup failure does not block the actual revoke flow')
  assert.match(content(one(el => el.tag === 'tr' && content(el).includes('Reporting key'), 'recovered revocation')), /Revoked/)

  // A POST can succeed server-side and lose its response. Recovery must be reachable,
  // with no modal over it and no tempting automatic or repeated creation.
  app.unmount()
  setupUnavailable = false
  credential = undefined
  loseCreateResponse = true
  mountPage()
  await flush()
  const postsBeforeUnknown = requests.filter(request => request.options?.method === 'POST').length
  await click(button('Create key'))
  await input(field('credential-name'), 'Lost response key')
  await click(button('Create key', one(el => el.tag === 'form', 'unknown-outcome form')))
  assert.equal(matching(el => el.tag === 'form').length, 0, 'Lost response closes the form so recovery controls are reachable')
  assert.equal(focused, field('credential-recovery'), 'Focus moves to the recovery instructions')
  assert.equal(button('Create key').props.disabled, true)
  assert.equal(button('I’ve reviewed my keys').props.disabled, true)
  assert.equal(secretFields().length, 0)
  await click(button('Refresh key list'))
  assert.ok(one(el => el.tag === 'tr' && content(el).includes('Lost response key'), 'created key with lost secret'))
  assert.equal(requests.filter(request => request.options?.method === 'POST').length, postsBeforeUnknown + 1)
  await click(labelled('Revoke Lost response key'))
  await click(button('Revoke key'))
  await click(button('I’ve reviewed my keys'))
  assert.equal(button('Create key').props.disabled, false)
  assert.equal(matching(el => el.props.id === 'credential-recovery').length, 0)

  // Direct MCP navigation explains why another key cannot be created at the limit.
  app.unmount()
  loseCreateResponse = false
  additionalCredentials = Array.from({ length: 9 }, (_, index) => ({ ...credential, id: `synthetic-${index}`, name: `Key ${index}` }))
  route.query = { tab: 'mcp' }
  mountPage()
  await flush()
  assert.equal(button('Create connection key').props.disabled, true)
  assert.match(content(), /All 10 active key slots are in use/)
  assert.ok(one(el => el.tag === 'a' && content(el).trim() === 'Manage API keys', 'MCP limit recovery link'))
  console.log('Developer UI: create, reveal, MCP, modal focus, revoke, unknown outcome, setup recovery and limits passed.')
} finally {
  app?.unmount()
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
}
