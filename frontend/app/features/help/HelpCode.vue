<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { Check, Copy } from 'lucide-vue-next'
const props = defineProps<{ label: string; language: string; value: string }>()
const status = shallowRef('')
const copying = shallowRef(false)
let resetTimer: ReturnType<typeof setTimeout> | undefined
watch(() => props.value, () => { status.value = '' })
onBeforeUnmount(() => clearTimeout(resetTimer))
async function copy() {
  copying.value = true
  clearTimeout(resetTimer)
  try {
    await navigator.clipboard.writeText(props.value)
    status.value = 'Copied'
    resetTimer = setTimeout(() => { status.value = '' }, 2500)
  } catch {
    status.value = 'Could not copy. Select the code and copy it manually.'
  } finally { copying.value = false }
}
</script>

<template>
  <figure class="help-code">
    <figcaption class="code-caption"><span>{{ label }}</span><button type="button" class="code-copy" :disabled="copying" :aria-label="t('Copy {name}', { name: label })" @click="copy"><Check v-if="status === 'Copied'" :size="14" aria-hidden="true" /><Copy v-else :size="14" aria-hidden="true" />{{ status === 'Copied' ? t('Copied') : t('Copy') }}</button></figcaption>
    <pre class="code-content" tabindex="0" :aria-label="`${label} (${language})`"><code>{{ value }}</code></pre>
    <span class="code-status" :class="{ 'copy-error': status && status !== 'Copied' }" role="status">{{ t(status) }}</span>
  </figure>
</template>

<style scoped>
.help-code { min-width: 0; overflow: hidden; border: 1px solid var(--line-strong); border-radius: var(--radius-control); background: var(--field-bg, #141517); }
.code-caption { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 46px; padding-left: 18px; border-bottom: 1px solid var(--line); color: var(--ink-3); font-size: 12px; }
.code-caption > span { min-width: 0; overflow-wrap: anywhere; padding-block: 10px; }
.code-copy { display: flex; flex-shrink: 0; align-items: center; gap: 7px; padding: 0 16px; min-height: 44px; color: var(--ink-2); }
.code-copy svg { flex-shrink: 0; }
.code-copy:hover { color: var(--ink); background: var(--surface); }
.code-content { padding: 20px; overflow-x: auto; font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace; font-size: 12px; line-height: 1.8; letter-spacing: 0; tab-size: 2; color: var(--code-ink, #d4dbd5); }
.code-status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.copy-error { position: static; display: block; width: auto; height: auto; padding: 12px 18px; overflow: visible; clip-path: none; color: var(--ink-2); font-size: 12px; }
@media print { .code-copy, .code-status { display: none; } .code-content { white-space: pre-wrap; overflow-wrap: anywhere; } }
</style>
