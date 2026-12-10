<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { Check, ChevronDown, Search } from 'lucide-vue-next'
import { SelectContent, SelectGroup, SelectItem, SelectItemIndicator, SelectItemText, SelectLabel, SelectPortal, SelectRoot, SelectTrigger, SelectViewport } from 'reka-ui'
import { useLocale } from '~/shared/i18n/useLocale'
import { formatTokens } from '~/entities/billing/types'

export interface ModelOption { value: string; label: string; disabled?: boolean; reason?: string; tokens?: number | null; count?: number; quality?: string; duration?: number }
const props = defineProps<{ options: ModelOption[]; mode: 'image' | 'video' }>()
const model = defineModel<string>({ required: true })
const { t, locale } = useLocale()
const query = shallowRef('')
const filtered = computed(() => props.options.filter(option => option.label.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())))
function searchKey(event: KeyboardEvent) {
  // Do not let Select's typeahead intercept spaces/letters in the search input.
  if (event.key === 'Escape' || event.key === 'Tab') return
  event.stopPropagation()
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    ;(event.currentTarget as HTMLElement).closest('.vela-model-menu')
      ?.querySelector<HTMLElement>('[role="option"]:not([data-disabled])')?.focus()
  }
}
const current = computed(() => props.options.find(option => option.value === model.value)?.label ?? model.value)
const descriptions: Record<string, string> = {
  'seedream-5-pro': 'Images with up to 6 references',
  'seedream-5-5': 'Images with up to 10 references',
  'seedream-5-flash': 'Lower-cost images · up to 10 references',
  'seedance-2-5': 'Video with sound · up to 30 seconds',
  'seedance-2-5-flash': 'Lower-cost video · up to 30 seconds',
  'seedance-2-0': 'Video with sound · up to 15 seconds',
  'seedance-2-0-fast': 'Faster video · up to 15 seconds',
  'seedance-2-0-mini': 'Lightweight video · up to 15 seconds',
  'minimax-h3': 'MiniMax video through Voplica',
  'h3-eros-max': 'Custom MiniMax variant · Beta7',
}
</script>

<template>
  <SelectRoot v-model="model" @update:open="query = ''">
    <SelectTrigger class="parameter-select model-trigger" :aria-label="`${t('Model')}: ${current}`">
      <span class="model-current">{{ current }}</span><ChevronDown :size="14" aria-hidden="true" />
    </SelectTrigger>
    <SelectPortal>
      <SelectContent class="vela-model-menu" position="popper" align="start" :side-offset="6" :collision-padding="12" @pointerdown.stop @wheel.stop>
        <label class="model-search"><Search :size="14" aria-hidden="true" /><input v-model="query" :placeholder="t('Search models')" :aria-label="t('Search models')" @keydown="searchKey" /></label>
        <SelectViewport class="model-viewport">
          <SelectGroup>
            <SelectLabel class="model-menu-label">{{ t(mode === 'image' ? 'Image models' : 'Video models') }}</SelectLabel>
            <SelectItem v-for="option in filtered" :key="option.value" :value="option.value" :disabled="option.disabled" class="model-option" :title="option.reason ? t(option.reason) : undefined">
              <span class="model-option-copy">
                <SelectItemText class="model-option-name">{{ option.label }}</SelectItemText>
                <span v-if="option.disabled || descriptions[option.value]" class="model-option-detail">{{ t(option.disabled ? 'Unavailable' : descriptions[option.value]!) }}</span>
              </span>
              <span v-if="option.tokens !== undefined" class="model-option-price">
                <strong>{{ option.tokens === null ? t('Pricing pending') : t('{count} tokens', { count: formatTokens(option.tokens, locale) }) }}</strong>
                <small v-if="option.tokens !== null">{{ option.quality }}<template v-if="option.duration"> · {{ option.duration }}{{ t('s') }}</template> · ×{{ option.count ?? 1 }}</small>
              </span>
              <span class="model-check"><SelectItemIndicator><Check :size="15" aria-hidden="true" /></SelectItemIndicator></span>
            </SelectItem>
            <p v-if="!filtered.length" class="model-empty">{{ t('No matching models') }}</p>
          </SelectGroup>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>

<style scoped>
.model-trigger { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-width: 0; height: auto; min-height: 32px; padding: 6px 10px; }
.model-trigger[data-state='open'] { border-color: var(--ink-3); background: var(--surface-2); }
.model-current { min-width: 0; white-space: normal; overflow-wrap: anywhere; text-align: left; }
.model-trigger > svg { flex-shrink: 0; color: var(--ink-3); }
:global(.vela-model-menu) { z-index: 110; width: max(288px, var(--reka-select-trigger-width)); max-width: min(360px, calc(100vw - 24px)); max-height: min(416px, var(--reka-select-content-available-height)); overflow: hidden; padding: 5px; color: var(--ink); border: 1px solid var(--line-strong); border-radius: 12px; background: var(--surface); box-shadow: var(--shadow-float); transform-origin: var(--reka-select-content-transform-origin); }
.model-search { display: flex; align-items: center; gap: 8px; padding: 9px 10px; margin-bottom: 3px; color: var(--ink-3); border-bottom: 1px solid var(--line); }
.model-search input { min-width: 0; width: 100%; background: transparent; color: var(--ink); font-size: 12px; outline: none; }
.model-search:focus-within { color: var(--accent); border-bottom-color: var(--accent); }
.model-viewport { max-height: min(358px, calc(var(--reka-select-content-available-height) - 56px)); overflow-y: auto; }
.model-empty { padding: 18px 10px; color: var(--ink-3); font-size: 12px; }
.model-menu-label { padding: 8px 10px; color: var(--ink-3); font-size: 11px; font-weight: 500; }
.model-option { display: flex; align-items: center; gap: 12px; min-height: 58px; padding: 10px; border: 1px solid transparent; border-radius: 8px; outline: none; cursor: pointer; }
.model-option[data-state='checked'] { background: var(--accent-soft); }
.model-option[data-highlighted] { border-color: var(--line-strong); background: var(--surface-2); }
.model-option[data-state='checked'][data-highlighted] { background: var(--accent-soft); border-color: var(--accent); }
.model-option[data-disabled] { opacity: .5; cursor: not-allowed; }
.model-option-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.model-option-name { font-size: 13px; line-height: 1.35; font-weight: 550; }
.model-option-detail { color: var(--ink-2); font-size: 11px; line-height: 1.4; }
.model-option-price { flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 3px; max-width: 106px; text-align: right; font-variant-numeric: tabular-nums; }
.model-option-price strong { font-size: 11px; font-weight: 550; line-height: 1.4; }
.model-option-price small { color: var(--ink-3); font-size: 10px; }
.model-check { display: inline-flex; width: 18px; flex-shrink: 0; color: var(--accent); }
</style>
