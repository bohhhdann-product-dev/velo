// Real UI in an in-memory host: no browser, account or network.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import { createRenderer, h, markRaw, nextTick, shallowRef } from 'vue'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('~/')) return { url: new URL(`../app/${specifier.slice(2)}${specifier.endsWith('.vue') ? '' : '.ts'}`, import.meta.url).href, shortCircuit: true }
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts') && !specifier.endsWith('.ts')) return next(specifier + '.ts', context)
    return next(specifier, context)
  },
  load(url, context, next) {
    let source
    if (url.endsWith('.vue')) {
      const { descriptor } = parse(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url) })
      source = `import { computed, shallowRef, watch, onMounted, onBeforeUnmount, nextTick, useTemplateRef } from 'vue';\n` + compileScript(descriptor, { id: url, inlineTemplate: true }).content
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
