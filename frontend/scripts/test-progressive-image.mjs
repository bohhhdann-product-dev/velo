import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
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
      source = compileScript(descriptor, { id: url, inlineTemplate: true }).content
    } else if (url.endsWith('.ts')) source = readFileSync(fileURLToPath(url), 'utf8')
    else return next(url, context)
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
  },
})
const all = el => [el, ...el.children.flatMap(all)]
const element = (type, text = '') => markRaw({ type, text, children: [], props: {}, parent: null, addEventListener() {}, removeEventListener() {} })
const renderer = createRenderer({
  createElement: element, createText: text => element('#text', text), createComment: text => element('#comment', text),
  setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text; el.children = [] },
  patchProp: (el, key, _old, value) => { el.props[key] = value },
  insert(el, parent, anchor = null) { if (el.parent) this.remove(el); const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, el); el.parent = parent },
  remove(el) { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null },
  parentNode: el => el.parent, nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})
const settle=async()=>{for(let i=0;i<6;i++){await Promise.resolve();await nextTick()}}
const { default: ProgressiveImage } = await import('../app/shared/ui/VProgressiveImage.vue')
const root = element('root')
const props = shallowRef({ src: '/view-one.jpg', previewSrc: '/small-one.webp', fallbackSrc: '/original-one.png', alt: 'A landscape' })
const app = renderer.createApp({ setup: () => () => h(ProgressiveImage, props.value) })
app.mount(root)
const pictures = () => all(root).filter(e => e.type === 'img')
const full = () => pictures().find(e => e.props.alt === props.value.alt)
const preview = () => pictures().find(e => e.props['data-preview'] !== undefined)
await settle()
assert.equal(preview().props.src, '/small-one.webp')
assert.match(full().props.class, /progressive-image__pending/)
assert.equal(full().props.decoding, 'async')
const first = full()
first.props.onLoad({ currentTarget: first })
await settle()
assert.equal(preview(), undefined, 'Remove preview after full load so transparent pixels do not reveal it')
assert.doesNotMatch(full().props.class, /progressive-image__pending/)
props.value = { src: '/view-two.jpg', previewSrc: '/small-two.webp', fallbackSrc: '/original-two.png', alt: 'Another landscape' }
await settle()
assert.equal(preview().props.src, '/small-two.webp')
first.props.onLoad({ currentTarget: first })
await settle()
assert.ok(preview(), 'Late load from the previous picture cannot remove the new preview')
const failed = full()
failed.props.onError({ currentTarget: failed })
await settle()
assert.equal(full().props.src, '/original-two.png', 'An unavailable display copy falls back to its original once')
assert.ok(preview())
failed.props.onLoad({ currentTarget: failed })
await settle()
assert.ok(preview(), 'Failed derivative load cannot settle its replacement')
const original = full()
original.props.onError({ currentTarget: original })
await settle()
assert.equal(full(), original, 'Failed original does not loop requests')
assert.ok(preview(), 'Keep the useful thumbnail after the original fails')
original.props.onLoad({ currentTarget: original })
await settle()
assert.equal(preview(), undefined)
props.value = { src: '/same.webp', previewSrc: '/same.webp', alt: 'Small picture' }
await settle()
assert.equal(pictures().length, 1, 'A shared preview and source need just one image')
assert.doesNotMatch(full().props.class, /progressive-image__pending/)
app.unmount()
console.log('PASS: preview first, full load, rapid image replacement, stale events, original fallback, failure retention and no duplicate image')
