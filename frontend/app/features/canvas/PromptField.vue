<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { PopoverRoot, PopoverAnchor, PopoverPortal, PopoverContent } from 'reka-ui'
import MentionMenu from './MentionMenu.vue'
import { Copy, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { mentionAt, insertMention } from '~/entities/studio/mentions'
import type { MentionOption } from '~/entities/studio/prompt'
const props = defineProps<{ id: string; expanded?: boolean; options: MentionOption[] }>()
const model = defineModel<string>({ required: true })
const emit = defineEmits<{
  mentionState: [range: ReturnType<typeof mentionAt>]
  dismiss: []
  commit: []
  submit: []
  edit: []
  cleared: [selection: [number, number, 'forward' | 'backward' | 'none']]
  history: [direction: 'past' | 'future', event: KeyboardEvent]
  mention: [option: MentionOption, range: { start: number; end: number }]
  createCharacter: [range: { start: number; end: number }]
}>()
const field = useTemplateRef<HTMLTextAreaElement>('field')
const menu = useTemplateRef<InstanceType<typeof MentionMenu>>('menu')
const mention = shallowRef<ReturnType<typeof mentionAt>>(null)
const search = shallowRef('')
const listId = useId()
const open = computed({
  get: () => !!mention.value,
  set: (value) => {
    if (!value) { mention.value = null; emit('mentionState', null) }
  },
})
function updateMention() {
  const el = field.value
  if (!el) return
  mention.value = mentionAt(el.value, el.selectionStart, el.selectionEnd)
  search.value = mention.value?.query ?? ''
  emit('mentionState', mention.value)
}
function input(event: Event) {
  emit('edit')
  model.value = (event.target as HTMLTextAreaElement).value
  updateMention()
}
async function pick(option: MentionOption) {
  if (!mention.value || option.disabled) return
  const range = mention.value
  const inserted = insertMention(model.value, range, option.handle)
  emit('edit')
  emit('mention', option, range)
  mention.value = null
  emit('mentionState', null)
  await nextTick()
  field.value?.focus({ preventScroll: true })
  field.value?.setSelectionRange(inserted.caret, inserted.caret)
}
function closeMentions() {
  mention.value = null
  emit('mentionState', null)
  field.value?.focus({ preventScroll: true })
}
function createCharacter() {
  if (!mention.value) return
  emit('createCharacter', mention.value)
  mention.value = null
  emit('mentionState', null)
}
function keydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  if ((event.ctrlKey || event.metaKey) && !event.altKey) {
    const key = event.key.toLowerCase()
    if (key === 'z' || (event.ctrlKey && key === 'y')) {
      emit('history', key === 'y' || event.shiftKey ? 'future' : 'past', event)
      if (event.defaultPrevented) return
    }
  }
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault()
    emit('submit')
    return
  }
  if (mention.value) {
    menu.value?.onKeyDown(event)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    emit('dismiss')
  }
}
function blur() {
  emit('commit')
}
async function clear() {
  const el = field.value
  const selection: [number, number, 'forward' | 'backward' | 'none'] = [
    el?.selectionStart ?? 0, el?.selectionEnd ?? 0, el?.selectionDirection ?? 'none',
  ]
  // Keep an uncommitted edit available to canvas Undo before clearing it.
  emit('commit')
  model.value = ''
  mention.value = null
  emit('mentionState', null)
  search.value = ''
  emit('commit')
  emit('cleared', selection)
  await nextTick()
  field.value?.focus({ preventScroll: true })
}
async function copyPrompt() {
  try {
    await navigator.clipboard.writeText(model.value)
    toast.success(locale.value === 'uk' ? 'Промпт скопійовано' : 'Prompt copied')
  } catch {
    toast.error(locale.value === 'uk' ? 'Не вдалося скопіювати промпт' : 'Could not copy the prompt')
  }
}
function interactOutside(event: CustomEvent<{ originalEvent: Event }>) {
  if (event.detail.originalEvent.target === field.value) event.preventDefault()
}
</script>
<template>
  <div class="prompt-field" :class="{ expanded }" @pointerdown.stop @keydown.stop @wheel.stop>
    <PopoverRoot v-model:open="open">
      <PopoverAnchor as-child>
        <textarea
          ref="field"
          :id="id"
          :value="model"
          :aria-label="t('Prompt')"
          :placeholder="t('Describe your scene. Use @ for characters and references…')"
          spellcheck="false"
          data-gramm="false"
          data-gramm_editor="false"
          data-enable-grammarly="false"
          :role="mention ? 'combobox' : undefined"
          :aria-expanded="mention ? true : undefined"
          :aria-controls="mention ? listId : undefined"
          :aria-activedescendant="mention ? menu?.activeId : undefined"
          aria-autocomplete="list"
          @input="input"
          @compositionstart="$emit('edit')"
          @click="updateMention"
          @keyup.left="updateMention"
          @keyup.right="updateMention"
          @keydown="keydown"
          @blur="blur"
        />
      </PopoverAnchor>
      <PopoverPortal
        ><PopoverContent
          class="mention-popover"
          style="z-index: 70"
          align="start"
          :side-offset="8"
          :collision-padding="12"
          prioritize-position
          position-strategy="fixed"
          update-position-strategy="always"
          :aria-label="t('Choose a character or reference')"
          data-canvas-popover
          @open-auto-focus.prevent
          @close-auto-focus.prevent
          @interact-outside="interactOutside"
          @escape-key-down.prevent="closeMentions"
          @keydown.stop
          @pointerdown.stop
        >
          <MentionMenu
            ref="menu"
            :id="listId"
            v-model:query="search"
            :options="options"
            @pick="pick"
            @close="closeMentions"
            @create-character="createCharacter"
          /> </PopoverContent
      ></PopoverPortal>
    </PopoverRoot>
    <button v-if="model.length" type="button" class="copy-prompt"
      :aria-label="locale === 'uk' ? 'Копіювати промпт' : 'Copy prompt'"
      :title="locale === 'uk' ? 'Копіювати промпт' : 'Copy prompt'"
      @pointerdown.prevent @click="copyPrompt"><Copy class="size-3" /></button>
    <button
      v-if="model.length"
      type="button"
      class="clear-prompt"
      :aria-label="t('Clear prompt')"
      :title="t('Clear prompt')"
      @pointerdown.prevent
      @click="clear"
    ><X class="size-3" /></button>
  </div>
</template>
<style scoped>
.prompt-field {
  position: relative;
  margin-top: 10px;
}
.prompt-field textarea {
  display: block;
  width: 100%;
  height: 88px;
  margin: 0;
  resize: none;
  background: none;
  color: var(--input-ink, #dadce0);
  font-size: 13px;
  line-height: 1.65;
  outline: none;
  user-select: text;
  padding-right: 56px;
}
.copy-prompt,
.clear-prompt {
  position: absolute;
  top: 0;
  right: 0;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 5px;
  color: var(--ink-3);
}
.copy-prompt:hover,
.copy-prompt:focus-visible,
.clear-prompt:hover,
.clear-prompt:focus-visible {
  background: var(--surface-3);
  color: var(--ink);
}
.copy-prompt { right: 28px; }
.expanded .copy-prompt { top: 8px; right: 38px; }
.expanded .clear-prompt { top: 8px; right: 8px; }
.prompt-field textarea::placeholder {
  color: var(--placeholder-ink, #747a83);
}
.expanded textarea {
  height: min(48vh, 420px);
  min-height: 180px;
  max-height: 60vh;
  resize: vertical;
  font-size: 15px;
  line-height: 1.8;
  padding: 16px 68px 16px 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--field-bg, #111314);
}
.expanded textarea:focus {
  border-color: var(--selection-border, #73997d);
}
.mention-popover {
  outline: none;
}
</style>
