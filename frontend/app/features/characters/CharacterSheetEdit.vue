<script setup lang="ts">
import { ArrowUpRight, Pencil } from 'lucide-vue-next'
import type { Character } from '~/entities/character/types'
import { useCharacterPlacement } from './useCharacterPlacement'
import { useLocale } from '~/shared/i18n/useLocale'
import VButton from '~/shared/ui/VButton.vue'
const props = defineProps<{ character: Character }>()
const { t } = useLocale()
const instructions = shallowRef('')
const { editSheet, placing } = useCharacterPlacement()
</script>

<template>
  <details class="sheet-edit">
    <summary><Pencil class="size-4" />{{ t('Edit reference sheet with AI') }}</summary>
    <form @submit.prevent="instructions.trim() && editSheet(props.character, instructions)">
      <label class="character-field"><span>{{ t('What would you like to change?') }}</span><textarea v-model="instructions" maxlength="1000" rows="3" :disabled="placing" :placeholder="t('For example: shoulder-length hair, keep the same face and outfit.')" /></label>
      <p>{{ t('Choose the model and review the token price in Studio. Your saved character changes only when you apply a finished image below.') }}</p>
      <VButton type="submit" :disabled="!instructions.trim() || placing" :aria-busy="placing || undefined">{{ placing ? t('Opening your canvas…') : t('Continue in Studio') }}<ArrowUpRight class="size-4" /></VButton>
    </form>
  </details>
</template>

<style scoped>
.sheet-edit { margin-top: 24px; border: 1px solid var(--line); border-radius: 14px; background: var(--panel-bg); }
.sheet-edit summary { display: flex; align-items: center; gap: 10px; cursor: pointer; min-height: 56px; padding: 16px 20px; font-size: 13px; font-weight: 500; }
.sheet-edit summary::-webkit-details-marker { display: none; }
.sheet-edit summary:focus-visible { outline: 2px solid var(--sage-ink); outline-offset: 3px; border-radius: 14px; }
.sheet-edit form { padding: 0 20px 20px; display: flex; flex-direction: column; align-items: flex-start; gap: 14px; }
.sheet-edit label { width: 100%; }
.sheet-edit textarea { width: 100%; min-height: 96px; resize: vertical; padding: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: var(--ink); font-size: 13px; line-height: 1.6; }
.sheet-edit p { font-size: 12px; color: var(--ink-3); line-height: 1.7; max-width: 650px; }
</style>
