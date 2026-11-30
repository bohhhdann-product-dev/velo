<script setup lang="ts">
import { PopoverRoot, PopoverAnchor, PopoverPortal, PopoverContent } from 'reka-ui'

const props = defineProps<{ label: string; to: string; compact: boolean; active?: boolean }>()
const open = defineModel<boolean>('open', { required: true })
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const panel = useTemplateRef<HTMLElement>('panel')
const id = useId()
let closeTimer: ReturnType<typeof setTimeout> | undefined
let fromHover = false
let restoreTrigger = false
function cancelClose() { clearTimeout(closeTimer) }
function showHover(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  cancelClose()
  if (open.value) return
  fromHover = true
  open.value = true
}
function showMenu() {
  cancelClose()
  fromHover = false
  open.value = true
  nextTick(() => panel.value?.querySelector<HTMLElement>('a, button:not(:disabled)')?.focus())
}
function leave() {
  cancelClose()
  closeTimer = setTimeout(() => {
    if (panel.value?.contains(document.activeElement) || trigger.value === document.activeElement) return
    open.value = false
  }, 160)
}
function leaveFocus(event: FocusEvent) {
  const next = event.relatedTarget as Node | null
  if (next && (panel.value?.contains(next) || trigger.value?.contains(next))) return
  open.value = false
}
function close() { cancelClose(); open.value = false }
function afterClose(event: Event) {
  event.preventDefault()
  if (restoreTrigger) nextTick(() => trigger.value?.focus({ preventScroll: true }))
  restoreTrigger = false
}
watch(() => props.compact, close)
watch(open, (value) => { if (!value) cancelClose() })
onBeforeUnmount(cancelClose)
</script>

<template>
  <PopoverRoot v-if="compact" v-model:open="open" :modal="false">
    <PopoverAnchor as-child>
      <button ref="trigger" type="button" class="nav-item sidebar-flyout-trigger" :class="{ active }"
        :aria-label="label" :aria-expanded="open" :aria-controls="id" aria-haspopup="true"
        @pointerenter="showHover" @pointerleave="leave" @blur="leaveFocus"
        @click="showMenu" @keydown.right.prevent="showMenu" @keydown.down.prevent="showMenu"
        @keydown.esc.stop.prevent="close">
        <slot name="icon" />
      </button>
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent :id="id" side="right" align="start" :side-offset="12" :collision-padding="12"
        class="sidebar-flyout" @pointerenter="cancelClose" @pointerleave="leave"
        @escape-key-down="restoreTrigger = true" @interact-outside="restoreTrigger = false"
        @open-auto-focus="fromHover && $event.preventDefault()" @close-auto-focus="afterClose">
        <nav ref="panel" :aria-label="label" @focusin="cancelClose" @focusout="leaveFocus">
          <p class="sidebar-flyout-title">{{ label }}</p>
          <slot :close="close" />
        </nav>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
  <NuxtLink v-else :to="to" class="nav-item" :class="{ active }" :aria-current="active ? 'page' : undefined">
    <slot name="icon" /><span class="sidebar-label">{{ label }}</span>
  </NuxtLink>
</template>

<style scoped>
.sidebar-flyout-trigger { width: 100%; justify-content: center; }
:global(.sidebar-flyout) { z-index: 120; width: 244px; max-width: calc(100vw - 90px); max-height: min(480px, var(--reka-popover-content-available-height)); overflow-y: auto; padding: 8px; border: 1px solid var(--line-strong); border-radius: 14px; background: var(--surface); box-shadow: var(--shadow-float); color: var(--ink); }
.sidebar-flyout-title { padding: 9px 10px 8px; font-size: 11px; color: var(--ink-3); overflow-wrap: anywhere; }
:slotted(.flyout-link) { display: flex; align-items: center; gap: 9px; width: 100%; padding: 10px; border-radius: 7px; font-size: 13px; text-align: left; line-height: 1.4; color: var(--ink-2); overflow-wrap: anywhere; }
:slotted(.flyout-link:hover), :slotted(.flyout-link:focus-visible) { background: var(--surface-2); color: var(--ink); }
:slotted(.flyout-link:disabled) { opacity: .45; }
:slotted(.flyout-separator) { margin: 6px 3px; border: 0; border-top: 1px solid var(--line); }
</style>
