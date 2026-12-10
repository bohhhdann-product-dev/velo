// Real voice editor, synthetic transport; no account, provider or browser required.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import { createRenderer, h, markRaw, nextTick, reactive } from 'vue'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '~/stores/workspace') return { url: 'vela-voice:workspace', shortCircuit: true }
    if (specifier.startsWith('~/')) return { url: new URL(`../app/${specifier.slice(2)}${specifier.endsWith('.vue') ? '' : '.ts'}`, import.meta.url).href, shortCircuit: true }
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts') && !specifier.endsWith('.ts')) return next(specifier + '.ts', context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'vela-voice:workspace') return { format: 'module', shortCircuit: true, source: 'export const useWorkspaceStore = () => globalThis.__voiceWorkspace' }
    let source
    if (url.endsWith('.vue')) {
      const { descriptor } = parse(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url) })
      source = `import { computed, shallowRef, watch, onBeforeUnmount, useTemplateRef } from 'vue';\n` + compileScript(descriptor, { id: url, inlineTemplate: true }).content
    } else if (url.endsWith('.ts')) source = readFileSync(fileURLToPath(url), 'utf8')
    else return next(url, context)
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
  },
})
const element = (type, text = '') => markRaw({ type, text, children: [], props: {}, parent: null })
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
const calls = []
let respond = async () => ({ voice: null })
const workspace = reactive({ sessionVersion: 1, request(path, options = {}) { calls.push({ path, ...options }); return respond(path, options) } })
const previous = globalThis.__voiceWorkspace, originalFetch = globalThis.fetch
globalThis.__voiceWorkspace = workspace
globalThis.fetch = () => { throw new Error('Unexpected network access') }
const { default: VoiceField } = await import('../app/features/characters/CharacterVoiceField.vue')
const root = element('root'), app = renderer.createApp({ render: () => h(VoiceField, { characterId: 'char-a' }) })
const button = label => all(root).find(el => el.type === 'button' && text(el).trim() === label)
const input = () => all(root).find(el => el.type === 'input')
try {
  app.mount(root); await settle()
  assert.match(text(root), /No voice selected/)
  const first = deferred(); respond = () => first.promise
  const file = new File(['synthetic audio bytes'], 'voice.wav', { type: 'audio/wav' })
  const upload = input().props.onChange({ target: { files: [file], value: '' } })
  await input().props.onChange({ target: { files: [file], value: '' } }); await settle()
  assert.equal(calls.filter(call => call.method === 'PUT').length, 1)
  assert.equal(all(root).filter(el => el.type === 'button')[0].props.disabled, true)
  const requestId = calls.at(-1).body.get('requestId')
  assert.match(requestId, /^[a-f0-9-]{36}$/)
  first.reject(new Error('Response lost')); await upload; await settle()
  assert.ok(button('Retry'))
  const voice = { assetId: 'voice-a', name: 'voice.wav', durationMs: 4000, url: '/api/assets/voice-a/file?variant=source' }
  respond = async () => ({ voice })
  await button('Retry').props.onClick(); await settle()
  assert.equal(calls.at(-1).body.get('requestId'), requestId, 'Unknown outcome retries the exact operation')
  assert.equal(all(root).find(el => el.type === 'audio').props.src, voice.url)
  respond = async () => { throw new Error('Delete failed') }
  await all(root).find(el => el.props['aria-label'] === 'Remove voice').props.onClick(); await settle()
  assert.ok(all(root).find(el => el.type === 'audio'), 'Failed deletion retains saved voice')
  respond = async () => ({ voice: null })
  await all(root).find(el => el.props['aria-label'] === 'Remove voice').props.onClick(); await settle()
  assert.equal(all(root).some(el => el.type === 'audio'), false)
  const late = deferred(); respond = () => late.promise
  const pending = input().props.onChange({ target: { files: [file], value: '' } })
  respond = async () => ({ voice: null }); workspace.sessionVersion++; await settle()
  late.resolve({ voice }); await pending; await settle()
  assert.equal(all(root).some(el => el.type === 'audio'), false, 'Old-account upload cannot restore private audio')
  assert.equal(button('Upload voice').props.disabled, false)
  console.log('PASS: voice upload, single-flight, stable retry, player, removal and account-change isolation')
} finally { app.unmount(); globalThis.__voiceWorkspace = previous; globalThis.fetch = originalFetch }
