<script setup lang="ts" generic="T extends string | number">
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { Check, ChevronDown } from 'lucide-vue-next'
import { useLocale } from '~/shared/i18n/useLocale'
const { t } = useLocale()

const props = defineProps<{
  /** short name shown before the value, e.g. "Aspect" */
  label?: string
  options: { value: T; label: string; shortLabel?: string; disabled?: boolean; reason?: string }[]
}>()

const model = defineModel<T>({ required: true })

function selectOption(value: unknown) {
  const option = props.options.find((option) => option.value === value)
  if (option && !option.disabled) model.value = option.value
}

const current = computed(
  () =>
    props.options.find((o) => o.value === model.value)?.shortLabel ??
    props.options.find((o) => o.value === model.value)?.label ??
    String(model.value),
)
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      class="parameter-select"
      :aria-label="label ? `${t(label)}: ${t(current)}` : t(current)"
    >
      {{ t(current) }}
      <ChevronDown class="size-3.5 text-ink-3" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        :side-offset="5"
        align="start"
        :collision-padding="12"
        class="vela-parameter-menu"
        @pointerdown.stop @wheel.stop
      >
        <DropdownMenuRadioGroup
          :model-value="model"
          :aria-label="label ? t(label) : undefined"
          @update:model-value="selectOption"
        >
          <DropdownMenuRadioItem
            v-for="option in options"
            :key="String(option.value)"
            :value="option.value"
            :disabled="option.disabled"
            :title="option.reason ? t(option.reason) : undefined"
            class="parameter-option"
            :data-selected="model === option.value || undefined"
          >
            {{ t(option.label) }}
            <span class="parameter-check" aria-hidden="true"><Check v-if="model === option.value" :size="14" /></span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
:global(.vela-parameter-menu) { z-index: 110; min-width: max(148px, var(--reka-dropdown-menu-trigger-width)); max-width: calc(100vw - 24px); max-height: var(--reka-dropdown-menu-content-available-height); overflow-y: auto; padding: 4px; background: var(--surface); color: var(--ink); border: 1px solid var(--line-strong); border-radius: 10px; box-shadow: var(--shadow-float); }
.parameter-option { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 34px; padding: 7px 10px; border-radius: 6px; font-size: 12px; line-height: 1.4; cursor: pointer; outline: none; }
.parameter-option[data-selected] { background: var(--accent-soft); }
.parameter-option[data-highlighted] { background: var(--surface-2); }
.parameter-option[data-disabled] { opacity: .45; cursor: not-allowed; }
.parameter-check { display: inline-flex; width: 14px; flex-shrink: 0; color: var(--accent); }
</style>
