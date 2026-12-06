// Real UI in an in-memory host: no browser, account or network.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import { createRenderer, h, markRaw, nextTick, reactive, shallowRef } from 'vue'
import { createPinia } from 'pinia'
registerHooks({
  resolve(specifier, context, next) {
    // These cases exercise quote/header copy; canvas and picker internals have
    // dedicated mounted suites and do not need browser layout in this host.
    if (specifier.endsWith('.vue') && (context.parentURL?.endsWith('/GeneratorNode.vue') || context.parentURL?.includes('/pages/p/')))
      return { url: new URL('./test-locale-shell.stub.js', import.meta.url).href, shortCircuit: true }
    if (specifier.startsWith('~/')) return { url: new URL(`../app/${specifier.slice(2)}${specifier.endsWith('.vue') ? '' : '.ts'}`, import.meta.url).href, shortCircuit: true }
    if (specifier.startsWith('.') && /\.(ts|vue)$/.test(context.parentURL ?? '') && !/\.(ts|vue|m?js|json|css)$/i.test(specifier)) return next(specifier + '.ts', context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.endsWith('/test-locale-shell.stub.js')) return { format: 'module', shortCircuit: true, source: `
      import { h } from 'vue'; export default { props: ['open'], render() {
        return this.open === false ? null : h('section', this.$slots.default?.())
      } }` }
    let source
    if (url.endsWith('.vue')) {
      const { descriptor } = parse(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url) })
      source = `import { computed, ref, shallowRef, watch, onMounted, onBeforeUnmount, nextTick, useTemplateRef } from 'vue';\n` + compileScript(descriptor, { id: url, inlineTemplate: true }).content
    } else if (url.endsWith('.ts')) source = readFileSync(fileURLToPath(url), 'utf8')
    else return next(url, context)
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
  },
})
const { providePreferences, translate } = await import('../app/shared/i18n/useLocale.ts')
const { uk } = await import('../app/shared/i18n/uk.ts')
const { default: NodePalette } = await import('../app/features/canvas/NodePalette.vue')
const { default: ReferenceNode } = await import('../app/features/canvas/ReferenceNode.vue')
const { default: HelpSearch } = await import('../app/features/help/HelpSearch.vue')
const all = el => [el, ...el.children.flatMap(all)]
const text = el => [el.text, ...el.children.map(text)].join('')
function element(type, text = '') {
  return markRaw({ type, text, tagName: String(type).toUpperCase(), children: [], props: {}, parent: null, listeners: {},
    focus() {}, select() {}, scrollIntoView() {}, addEventListener(name, listener) { this.listeners[name] = listener }, removeEventListener(name) { delete this.listeners[name] },
    querySelector(selector) { return all(this).find(el => el.type === selector) ?? null }, querySelectorAll(selector) { return all(this).filter(el => el.type === selector) },
  })
}
const renderer = createRenderer({
  createElement: element, createText: text => element('#text', text), createComment: text => element('#comment', text),
  setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text; el.children = [] },
  patchProp: (el, key, _old, value) => { el.props[key] = value; if (key === 'value') el.value = value },
  insert(el, parent, anchor = null) { if (el.parent) this.remove(el); const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, el); el.parent = parent },
  remove(el) { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null },
  parentNode: el => el.parent, nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})
const locale = shallowRef('en'), theme = shallowRef('dark')
const userName = 'Image generator' // Deliberate collision with a UI translation key.
const app = renderer.createApp({ setup() {
  providePreferences(locale, theme)
  return () => h('main', [h(NodePalette), h(HelpSearch), h(ReferenceNode, {
    node: { id: 'reference', type: 'reference', assetKind: 'image', name: userName, handle: 'my-reference', url: '/synthetic.png', x: 0, y: 0 }, selected: false,
  })])
} })
app.component('NuxtLink', { props: ['to'], render() { return h('a', { href: this.to }, this.$slots.default?.()) } })
const root = element('root'), originalDocument = globalThis.document
globalThis.document = { activeElement: null }
try {
  app.mount(root)
  assert.match(text(root), /Image generator/)
  locale.value = 'uk'; await nextTick()
  assert.match(text(root), /Генератор зображень/)
  assert.match(text(root), /Знайдіть відповідь/)
  const image = all(root).find(el => el.type === 'img')
  assert.equal(image.props.alt, userName, 'User names must not be translated')
  assert.ok(all(root).some(el => el.props['aria-label'] === `Видалити ${userName}`), 'Translated labels retain the exact user name')
  const paletteSearch = all(root).find(el => el.props.placeholder === 'Пошук вузлів…')
  paletteSearch.value = 'відео'; paletteSearch.listeners.input({ target: paletteSearch }); await nextTick()
  assert.match(text(root), /Генератор відео/)
  assert.doesNotMatch(text(root), /Генератор зображень/)
  const helpSearch = all(root).find(el => el.props.id === 'help-search-input')
  helpSearch.value = 'асистента'; helpSearch.listeners.input({ target: helpSearch }); await nextTick()
  assert.match(text(root), /Під’єднайте асистента через MCP/)
  const helpHits = all(root).filter(el => el.type === 'a' && el.props.class === 'search-result')
  assert.ok(helpHits.length > 0, 'Ukrainian search returns article links')
  assert.ok(text(root).includes(`Знайдено статей: ${helpHits.length}`), 'Status announces the actual number of matching articles')
  locale.value = 'en'; await nextTick()
  assert.match(text(root), /Find an answer/)
  assert.equal(image.props.alt, userName)
} finally { app.unmount(); if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument }

// Mount the actual billing pages with fixture-only reads. Changing the locale
// must reformat every number without rewriting ledger data or making a purchase.
const { default: BillingPage } = await import('../app/pages/billing/index.vue')
const { default: CheckoutPage } = await import('../app/pages/billing/checkout/[id].vue')
const { useBillingStore } = await import('../app/stores/billing.ts')
const { useWorkspaceStore } = await import('../app/stores/workspace.ts')
const pinia = createPinia(), billing = useBillingStore(pinia), workspace = useWorkspaceStore(pinia)
const ledger = [
  { kind: 'welcome', amount: 500, label: 'Welcome tokens' },
  { kind: 'demo_purchase', amount: 10000, label: 'Test purchase · 10,000 tokens' },
  { kind: 'reserve', amount: 0, label: 'Reserved 2000 tokens for generation' },
  { kind: 'release', amount: 0, label: '1000 reserved tokens returned' },
  { kind: 'spend', amount: -1234, label: 'Generation completed' },
  { kind: 'admin_grant', amount: 10, label: 'Welcome tokens' },
  { kind: 'admin_grant', amount: 25, label: 'Test purchase · 25,000 tokens' },
  { kind: 'future_event', amount: 1, label: 'Generation completed' },
].map((entry, index) => ({ ...entry, id: `entry-${index}`, createdAt: 1700000000000 }))
billing.wallet = {
  availableTokens: 10500, reservedTokens: 2000, totalTokens: 12500, welcomeTokens: 500,
  discountPercent: 0, nsfwEnabled: false, isAdmin: false, tokenUsd: .001, demoCheckoutEnabled: true,
  packs: [{ id: 'starter', tokens: 10000, priceCents: 1000, currency: 'USD' }, { id: 'creator', tokens: 25000, priceCents: 2500, currency: 'USD' }],
  ledger,
}
const initialWallet = structuredClone(billing.wallet), initialLedger = structuredClone(ledger)
const route = reactive({ params: { id: 'pending' } })
const checkoutFixture = { id: 'pending', packId: 'starter', tokens: 10000, priceCents: 1000, currency: 'USD', demo: true, createdAt: 1700000000000 }
billing.refresh = async () => {}
billing.getCheckout = async id => ({ ...checkoutFixture, id, status: id === 'paid' ? 'paid' : 'pending' })
billing.createCheckout = billing.confirmCheckout = async () => { assert.fail('Locale changes must not create or confirm purchases') }
workspace.live = true
const originalUseHead = globalThis.useHead, originalUseRoute = globalThis.useRoute
globalThis.useHead = () => {}
globalThis.useRoute = () => route
const billingApp = renderer.createApp({ setup() {
  providePreferences(locale, theme)
  return () => h('main', [h(BillingPage), h(CheckoutPage)])
} })
billingApp.use(pinia)
billingApp.component('NuxtLink', { props: ['to'], render() { return h('a', { href: this.to }, this.$slots.default?.()) } })
const billingRoot = element('root')
const inClass = name => all(billingRoot).find(el => el.props.class === name)
const activityRows = () => all(inClass('activity-list')).filter(el => el.type === 'li')
const activityLabels = () => activityRows().map(row => all(row).find(el => el.type === 'span').text)
const settled = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
try {
  billingApp.mount(billingRoot); await settled()
  assert.match(text(inClass('wallet-summary')), /10,500/)
  assert.match(text(inClass('token-packs')), /25,000/)
  assert.equal(activityLabels()[1], 'Test purchase · 10,000 tokens')
  assert.match(text(inClass('checkout-summary')), /10,000/)
  assert.match(text(inClass('checkout-total')), /\$0\.00/)
  locale.value = 'uk'; await settled()
  const number = value => new Intl.NumberFormat('uk-UA').format(value)
  const money = cents => new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' }).format(cents / 100)
  assert.ok(text(inClass('wallet-summary')).includes(number(10500)), 'Available balance follows Ukrainian grouping')
  assert.ok(text(inClass('wallet-summary')).includes(number(2000)), 'Reserved balance follows Ukrainian grouping')
  assert.ok(text(inClass('token-packs')).includes(number(25000)), 'Pack quantities follow Ukrainian grouping')
  assert.ok(text(inClass('token-packs')).includes(money(2500)), 'Pack prices follow Ukrainian decimal formatting')
  assert.deepEqual(activityLabels(), [
    'Вітальні токени', `Тестова купівля · ${number(10000)} токенів`,
    `Зарезервовано ${number(2000)} токенів для генерації`, `Повернено ${number(1000)} зарезервованих токенів`,
    'Генерацію завершено', 'Welcome tokens', 'Test purchase · 25,000 tokens', 'Generation completed',
  ], 'Only known system activities are translated; notes and unknown entries remain exact')
  assert.ok(text(activityRows()[1]).includes(`+${number(10000)}`), 'Positive ledger amount is localized')
  assert.ok(text(activityRows()[4]).includes(number(-1234)), 'Negative ledger amount retains its sign and value')
  assert.ok(text(inClass('checkout-summary')).includes(number(10000)))
  assert.ok(text(inClass('checkout-summary')).includes(money(1000)))
  assert.ok(text(inClass('checkout-total')).includes(money(0)), 'Test charge uses the same locale formatter')
  route.params.id = 'paid'; await settled()
  assert.ok(text(inClass('checkout-card')).includes(`${number(10000)} токенів тепер на вашому рахунку.`))
  assert.ok(text(inClass('checkout-total')).includes(number(10500)), 'Paid checkout balance follows the locale')
  locale.value = 'en'; await settled()
  assert.match(text(inClass('wallet-summary')), /10,500/)
  assert.equal(activityLabels()[1], 'Test purchase · 10,000 tokens')
  assert.match(text(inClass('checkout-total')), /10,500/)
  assert.deepEqual(billing.wallet, initialWallet)
  assert.deepEqual(ledger, initialLedger, 'Formatting must never rewrite server ledger values or labels')
} finally {
  billingApp.unmount()
  if (originalUseHead === undefined) delete globalThis.useHead; else globalThis.useHead = originalUseHead
  if (originalUseRoute === undefined) delete globalThis.useRoute; else globalThis.useRoute = originalUseRoute
}
console.log('PASS: mounted billing/checkout locale changes, system activity labels, exact notes, signed amounts and immutable wallet data')

const { default: GeneratorNode } = await import('../app/features/canvas/GeneratorNode.vue')
const { default: CanvasPage } = await import('../app/pages/p/[id].vue')
const { useStudioStore } = await import('../app/stores/studio.ts')
const canvasPinia = createPinia(), studio = useStudioStore(canvasPinia)
const canvasWorkspace = useWorkspaceStore(canvasPinia), canvasBilling = useBillingStore(canvasPinia)
const canvasProject = studio.createProject('Unchanged project title')
const generator = studio.addGeneratorNode(canvasProject.id, 0, 0, 'video')
// Locale fixture keeps a stable multi-output quote, independent of new-node defaults.
generator.draft.videoQuality = '720p'
generator.draft.count = 2
studio.credits = 9936
globalThis.useRoute = () => ({ params: { id: canvasProject.id } })
const canvasApp = renderer.createApp({ setup() {
  providePreferences(locale, theme)
  return () => h('main', [h(CanvasPage), h(GeneratorNode, { node: generator, projectId: canvasProject.id, selected: true })])
} })
canvasApp.use(canvasPinia)
canvasApp.component('NuxtLink', { props: ['to'], render() { return h('a', { href: this.to }, this.$slots.default?.()) } })
const canvasRoot = element('root')
const canvasText = name => text(all(canvasRoot).find(el => el.props.class === name))
try {
  canvasApp.mount(canvasRoot); await settled()
  assert.match(canvasText('credit-balance'), /9,936/)
  assert.match(canvasText('generation-price'), /4,854/)
  locale.value = 'uk'; await settled()
  const number = value => new Intl.NumberFormat('uk-UA').format(value)
  assert.ok(canvasText('credit-balance').includes(number(9936)))
  assert.ok(canvasText('generation-price').includes(`Токенів: ${number(4854)}`))
  assert.equal(canvasProject.title, 'Unchanged project title')
  const originalQuote = studio.generationQuote(canvasProject.id, generator.id)
  studio.generationQuote = () => ({ ...originalQuote, totalTokens: 4854, referenceSurchargeTokens: 1234 })
  canvasBilling.wallet = { ...initialWallet, availableTokens: 100 }
  canvasWorkspace.live = true
  await settled()
  assert.ok(canvasText('generation-price').includes(number(1234 * generator.draft.count)), 'Reference surcharge follows the locale')
  assert.ok(canvasText('generation-buy').includes(number(4754)), 'Token shortage follows the locale')
  locale.value = 'en'; await settled()
  assert.match(canvasText('generation-price'), /4,854/)
  assert.match(canvasText('generation-buy'), /4,754/)
} finally {
  canvasApp.unmount()
  if (originalUseRoute === undefined) delete globalThis.useRoute; else globalThis.useRoute = originalUseRoute
}
console.log('PASS: mounted generator quote/surcharge/shortage and demo header balance follow locale changes')

for (const [source, translated] of Object.entries(uk)) {
  const params = value => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()
  assert.deepEqual(params(translated), params(source), `Interpolation parameters: ${source}`)
}
assert.equal(translate('uk', '{count} outputs', { count: 2 }), 'Результатів: 2')
assert.equal(translate('uk', 'Unexpected provider detail'), 'Unexpected provider detail')
assert.equal(translate('en', 'Delete {name}', { name: 'Зоря' }), 'Delete Зоря')
// Literal UI calls must not silently fall back to English. Model/code/shortcut names stay stable.
const stable = new Set(['API', 'MCP', 'NSFW', 'NSFW / 18+', 'User-Agent', '480p', 's', 'N', 'V / H', '⌘G / ⌘⇧G', '⌘C / ⌘V / ⌘D', '⌘Z / ⌘⇧Z', 'Mara', '@mara', '@coast', 'stdio'])
const missing = new Set()
function check(code) {
  const sf = ts.createSourceFile('copy.ts', code, ts.ScriptTarget.Latest, true)
  function keys(node) {
    if (!node) return
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) { if (/[A-Za-z]/.test(node.text) && !Object.hasOwn(uk, node.text) && !stable.has(node.text)) missing.add(node.text) }
    else if (ts.isConditionalExpression(node)) { keys(node.whenTrue); keys(node.whenFalse) }
  }
  function visit(node) { if (ts.isCallExpression(node) && node.expression.getText(sf) === 't') keys(node.arguments[0]); ts.forEachChild(node, visit) }
  visit(sf)
}
function scan(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const filename = `${directory}/${entry.name}`
    if (entry.isDirectory()) scan(filename)
    else if (filename.endsWith('.vue')) {
      const { descriptor } = parse(readFileSync(filename, 'utf8'))
      if (descriptor.scriptSetup) check(descriptor.scriptSetup.content)
      function walk(node) { if (node.type === 5) check(`(${node.content.content})`); if (node.type === 1) for (const prop of node.props) if (prop.type === 7 && prop.exp) check(`(${prop.exp.content})`); node.children?.forEach(walk) }
      if (descriptor.template) walk(descriptor.template.ast)
    }
  }
}
scan(fileURLToPath(new URL('../app', import.meta.url)))
assert.deepEqual([...missing].sort(), [], 'Every literal UI translation key has Ukrainian copy')
console.log('PASS: mounted locale switching, Ukrainian node/help search, exact user-content preservation, interpolation and UI dictionary coverage')
