// Actual flyout controller mounted without a browser. Reka placement/dismissal
// stays a native-browser check; these tests cover our hover/focus state machine.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import { createRenderer, h, markRaw, nextTick, reactive } from 'vue'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'reka-ui') return { url: new URL('./test-sidebar-reka.stub.js', import.meta.url).href, shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.endsWith('/test-sidebar-reka.stub.js')) return { format: 'module', shortCircuit: true, source: `
      import { h, provide, inject } from 'vue';
      export const PopoverRoot = { props: ['open'], setup(props, { slots, attrs }) { provide('sidebar-popover', props); return () => h('popover-root', attrs, slots.default?.()) } };
      export const PopoverAnchor = { props: ['asChild'], setup(_, { slots }) { return () => slots.default?.() } };
      export const PopoverPortal = { setup(_, { slots }) { return () => slots.default?.() } };
      export const PopoverContent = { setup(_, { slots, attrs }) { const state = inject('sidebar-popover'); return () => state.open ? h('panel', attrs, slots.default?.()) : null } };
    ` }
    if (!url.endsWith('.vue')) return next(url, context)
    const { descriptor } = parse(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url) })
    const source = `import { shallowRef, watch, onBeforeUnmount, nextTick, useTemplateRef, useId } from 'vue';\n` + compileScript(descriptor, { id: url, inlineTemplate: true }).content
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
  },
})
const { default: SidebarFlyout } = await import('../app/features/workspace/SidebarFlyout.vue')
const all = el => [el, ...el.children.flatMap(all)]
function element(type, text = '') {
  return markRaw({ type, text, children: [], props: {}, parent: null,
    focus() { document.activeElement = this },
    contains(target) { return all(this).includes(target) },
    querySelector() { return all(this).find(el => el.type === 'a' || (el.type === 'button' && !el.props.disabled)) ?? null },
  })
}
const renderer = createRenderer({
  createElement: element, createText: text => element('#text', text), createComment: text => element('#comment', text),
  setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text; el.children = [] },
  patchProp: (el, key, _old, value) => { el.props[key] = value },
  insert(el, parent, anchor = null) { if (el.parent) this.remove(el); const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, el); el.parent = parent },
  remove(el) { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null },
  parentNode: el => el.parent, nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})
const state = reactive({ compact: true, active: null }), root = element('root'), previousDocument = globalThis.document
const body = element('body')
globalThis.document = { body, activeElement: body }
const app = renderer.createApp({ render() { return h('aside', ['Characters', 'Library'].map(label => h(SidebarFlyout, {
  label, to: `/${label.toLowerCase()}`, compact: state.compact, open: state.active === label,
  'onUpdate:open': open => { if (open) state.active = label; else if (state.active === label) state.active = null },
}, {
  icon: () => h('svg'), default: ({ close }) => [h('a', { href: '/characters', onClick: close }, 'All characters'), h('button', { onClick: close }, 'Create character')],
}))) } })
app.component('NuxtLink', { props: ['to'], render() { return h('a', { href: this.to }, this.$slots.default?.()) } })
const trigger = (label = 'Characters') => all(root).find(el => el.props['aria-controls'] && el.props['aria-label'] === label)
const panel = () => all(root).find(el => el.type === 'panel')
const settle = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
const afterCloseDelay = async () => { await new Promise(resolve => setTimeout(resolve, 185)); await settle() }
try {
  app.mount(root)
  assert.equal(trigger().props['aria-expanded'], false)
  trigger().props.onPointerenter({ pointerType: 'touch' }); await settle()
  assert.equal(panel(), undefined, 'Touch hovering must not create a menu')
  trigger().props.onPointerenter({ pointerType: 'mouse' }); await settle()
  assert.ok(panel())
  assert.equal(document.activeElement, body, 'Hover must not move keyboard focus')
  trigger().props.onPointerleave(); await afterCloseDelay()
  assert.equal(panel(), undefined, 'Leaving the trigger closes a hover-only menu')
  // Moving to another icon must replace even a menu whose trigger retains focus.
  trigger().focus()
  trigger().props.onPointerenter({ pointerType: 'mouse' }); await settle()
  trigger().props.onPointerleave()
  trigger('Library').props.onPointerenter({ pointerType: 'mouse' }); await settle()
  assert.equal(trigger().props['aria-expanded'], false)
  assert.equal(trigger('Library').props['aria-expanded'], true)
  assert.equal(all(root).filter(el => el.type === 'panel').length, 1, 'Sibling flyouts cannot overlap')
  assert.equal(document.activeElement, trigger(), 'Hover replacement does not steal keyboard focus')
  await afterCloseDelay()
  assert.equal(trigger('Library').props['aria-expanded'], true, 'An old close timer cannot close the newly opened sibling')
  document.activeElement = body
  trigger('Library').props.onPointerleave(); await afterCloseDelay()
  assert.equal(panel(), undefined)
  trigger().focus()
  for (const handler of [].concat(trigger().props.onKeydown)) handler({ key: 'ArrowRight', stopPropagation() {}, preventDefault() {} })
  await settle()
  assert.ok(panel())
  assert.equal(document.activeElement.type, 'a', 'Click/keyboard activation focuses the first action')
  trigger().props.onPointerleave(); await afterCloseDelay()
  assert.ok(panel(), 'A pointer leaving must not close a menu being used by keyboard')
  const focused = document.activeElement
  focused.props.onClick(); await settle()
  assert.equal(panel(), undefined, 'Choosing a destination closes the menu')
  document.activeElement = body
  trigger().props.onPointerenter({ pointerType: 'mouse' }); await settle()
  const nav = all(root).find(el => el.type === 'nav')
  nav.props.onFocusout({ relatedTarget: body }); await settle()
  assert.equal(panel(), undefined, 'Tabbing outside closes the menu')
  trigger().props.onClick(); await settle()
  const closeAutoFocus = panel().props.onCloseAutoFocus
  panel().props.onEscapeKeyDown()
  all(root).find(el => el.type === 'popover-root').props['onUpdate:open'](false)
  await settle()
  document.activeElement = body
  closeAutoFocus({ preventDefault() {} }); await settle()
  assert.equal(document.activeElement, trigger(), 'Escape restores the trigger after the popup closes')
  document.activeElement = body
  trigger().props.onPointerenter({ pointerType: 'mouse' }); await settle()
  state.compact = false; await settle()
  assert.equal(panel(), undefined, 'Expanding the sidebar removes its flyout')
  assert.ok(all(root).some(el => el.type === 'a' && el.props.href === '/characters'), 'Expanded sidebar keeps direct links')
  state.compact = true; await settle()
  assert.equal(trigger().props['aria-expanded'], false)
} finally { app.unmount(); if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument }
console.log('PASS: sidebar hover/touch/click focus, pointer/focus exit, selection and compact/expanded state')
