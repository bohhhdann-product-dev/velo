<script setup lang="ts">
import { computed } from 'vue'
import { Check, ChevronDown } from 'lucide-vue-next'
import { SelectContent, SelectGroup, SelectItem, SelectItemIndicator, SelectItemText, SelectLabel, SelectPortal, SelectRoot, SelectTrigger, SelectViewport } from 'reka-ui'
import { useLocale } from '~/shared/i18n/useLocale'

export interface ModelOption { value: string; label: string; disabled?: boolean; reason?: string }
const props = defineProps<{ options: ModelOption[]; mode: 'image' | 'video' }>()
const model = defineModel<string>({ required: true })
const { t } = useLocale()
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
  <SelectRoot v-model="model">
    <SelectTrigger class="parameter-select model-trigger" :aria-label="`${t('Model')}: ${current}`">
      <span class="model-current">{{ current }}</span><ChevronDown :size="14" aria-hidden="true" />
    </SelectTrigger>
    <SelectPortal>
      <SelectContent class="vela-model-menu" position="popper" align="start" :side-offset="6" :collision-padding="12" @pointerdown.stop @wheel.stop>
        <SelectViewport class="model-viewport">
          <SelectGroup>
            <SelectLabel class="model-menu-label">{{ t(mode === 'image' ? 'Image models' : 'Video models') }}</SelectLabel>
            <SelectItem v-for="option in options" :key="option.value" :value="option.value" :disabled="option.disabled" class="model-option" :title="option.reason ? t(option.reason) : undefined">
              <span class="model-option-copy">
                <SelectItemText class="model-option-name">{{ option.label }}</SelectItemText>
                <span v-if="option.disabled || descriptions[option.value]" class="model-option-detail">{{ t(option.disabled ? 'Unavailable' : descriptions[option.value]!) }}</span>
              </span>
              <span class="model-check"><SelectItemIndicator><Check :size="15" aria-hidden="true" /></SelectItemIndicator></span>
            </SelectItem>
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
.model-viewport { max-height: inherit; }
.model-menu-label { padding: 8px 10px; color: var(--ink-3); font-size: 11px; font-weight: 500; }
.model-option { display: flex; align-items: center; gap: 12px; min-height: 58px; padding: 10px; border: 1px solid transparent; border-radius: 8px; outline: none; cursor: pointer; }
.model-option[data-state='checked'] { background: var(--accent-soft); }
.model-option[data-highlighted] { border-color: var(--line-strong); background: var(--surface-2); }
.model-option[data-state='checked'][data-highlighted] { background: var(--accent-soft); border-color: var(--accent); }
.model-option[data-disabled] { opacity: .5; cursor: not-allowed; }
.model-option-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.model-option-name { font-size: 13px; line-height: 1.35; font-weight: 550; }
.model-option-detail { color: var(--ink-2); font-size: 11px; line-height: 1.4; }
.model-check { display: inline-flex; width: 18px; flex-shrink: 0; color: var(--accent); }
</style>
