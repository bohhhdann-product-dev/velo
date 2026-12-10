<script setup lang="ts">
import { Check, LoaderCircle, Pencil, X } from 'lucide-vue-next'
import { useLocale } from '~/shared/i18n/useLocale'

const props = defineProps<{
  name: string
  editable: boolean
  blocked?: boolean
  save: (name: string) => Promise<void>
}>()
const { t } = useLocale()
const editing = shallowRef(false)
const saving = shallowRef(false)
const draft = shallowRef('')
const error = shallowRef('')
const input = useTemplateRef<HTMLInputElement>('input')
const pencil = useTemplateRef<HTMLButtonElement>('pencil')
let original = ''
const attempted = shallowRef(false)
let active = true
onBeforeUnmount(() => { active = false })
watch(() => props.editable, editable => { if (!editable && !saving.value) editing.value = false })

async function begin() {
  original = props.name
  draft.value = original
  error.value = ''
  attempted.value = false
  editing.value = true
  await nextTick()
  input.value?.focus()
  input.value?.select()
}
async function finish(cancel = false) {
  if (saving.value || (props.blocked && (!cancel || attempted.value))) return
  const name = cancel ? original : draft.value.trim().slice(0, 60)
  saving.value = true
  error.value = ''
  try {
    // A failed request may already have saved. Cancellation restores through the
    // same revision-aware queue, rather than only hiding the unsaved field.
    if (attempted.value || (!cancel && name !== props.name)) {
      attempted.value = true
      await props.save(name)
    }
    if (!active) return
    editing.value = false
    await nextTick()
    pencil.value?.focus()
  } catch {
    if (active) error.value = 'Could not save the name. Try again.'
  } finally {
    if (active) saving.value = false
  }
}
function onKeydown(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    void finish(true)
  }
}
</script>

<template>
  <div class="character-name-title">
    <form v-if="editing" class="name-form" @submit.prevent="finish()" @keydown="onKeydown">
      <div class="name-controls">
        <input ref="input" :value="draft" @input="draft = ($event.target as HTMLInputElement).value" :aria-label="t('Character name')" :aria-invalid="!!error || undefined"
          :disabled="saving" maxlength="60" autocomplete="off" :placeholder="t('New character')" />
        <button type="submit" class="name-action" :aria-label="t('Save name')" :disabled="saving || blocked">
          <LoaderCircle v-if="saving" class="size-4 animate-spin" /><Check v-else class="size-4" />
        </button>
        <button type="button" class="name-action" :aria-label="t('Cancel')" :disabled="saving || (blocked && attempted)" @click="finish(true)"><X class="size-4" /></button>
      </div>
      <p v-if="error" role="alert">{{ t(error) }}</p>
    </form>
    <div v-else class="name-display">
      <h1>{{ name || t('New character') }}</h1>
      <button v-if="editable" ref="pencil" type="button" class="name-action" :aria-label="t('Rename character')" @click="begin"><Pencil class="size-4" /></button>
    </div>
  </div>
</template>

<style scoped>
.character-name-title { min-width: 0; max-width: 100%; }
.name-display, .name-controls { display: flex; align-items: center; gap: 8px; min-width: 0; }
h1 { min-width: 0; font-size: 29px; font-weight: 600; letter-spacing: -1px; line-height: 1.25; overflow-wrap: anywhere; }
.name-form { width: min(100%, 460px); }
input { min-width: 0; width: 100%; padding: 6px 10px; font-size: 22px; line-height: 1.4; color: var(--ink); background: var(--surface-2); border: 1px solid var(--line); border-radius: 8px; }
.name-action { display: grid; place-items: center; flex: 0 0 36px; width: 36px; height: 36px; color: var(--ink-2); border-radius: 8px; }
.name-action:hover { color: var(--ink); background: var(--surface-2); }
.name-action:disabled { opacity: .45; cursor: default; }
.name-action:focus-visible, input:focus-visible { outline: 2px solid var(--sage); outline-offset: 3px; }
.name-form p { margin-top: 8px; color: var(--danger-ink, #d28e85); font-size: 12px; line-height: 1.5; }
@media (max-width: 640px) { h1 { font-size: 25px; } .name-action { width: 44px; height: 44px; flex-basis: 44px; } input { font-size: 18px; } }
</style>
