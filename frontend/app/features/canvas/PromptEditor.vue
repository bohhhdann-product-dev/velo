<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { Maximize2 } from 'lucide-vue-next'
import PromptField from './PromptField.vue'
import VModal from '~/shared/ui/VModal.vue'
import { insertMention, handleFromName, mentionAt } from '~/entities/studio/mentions'
import { useStudioStore } from '~/stores/studio'
import { useCharactersStore } from '~/stores/characters'
import { characterAsset } from '~/features/characters/useCharacterPlacement'
import type { MentionOption } from '~/entities/studio/prompt'
import { toast } from 'vue-sonner'

const props = defineProps<{ projectId: string; nodeId: string }>()
const model = defineModel<string>({ required: true })
const emit = defineEmits<{ commit: []; submit: [] }>()
const studio = useStudioStore()
const characters = useCharactersStore()
const expanded = shallowRef(false)
// Only the latest Clear belongs to canvas history while a textarea has focus.
let clearStep: {
  direction: 'past' | 'future'
  checkpoint: string
  text: string
  selection: [number, number, 'forward' | 'backward' | 'none']
} | null = null
function forgetClear() { clearStep = null }
watch([() => props.projectId, () => props.nodeId], forgetClear)
function rememberClear(selection: [number, number, 'forward' | 'backward' | 'none']) {
  const checkpoint = studio.history[props.projectId]?.past.at(-1)
  clearStep = checkpoint ? { direction: 'past', checkpoint, text: '', selection } : null
}
watch(model, (text) => {
  if (clearStep && text !== clearStep.text) forgetClear()
})
async function travelClear(direction: 'past' | 'future', event: KeyboardEvent) {
  const history = studio.history[props.projectId]
  const step = clearStep
  if (!step || step.direction !== direction || model.value !== step.text
    || history?.[direction].at(-1) !== step.checkpoint) return
  event.preventDefault()
  studio.travel(props.projectId, direction)
  const node = studio.project(props.projectId)?.nodes.find((node) => node.id === props.nodeId)
  if (node?.type !== 'generator') { forgetClear(); return }
  const reverse = direction === 'past' ? 'future' : 'past'
  clearStep = { ...step, direction: reverse, checkpoint: history[reverse].at(-1)!, text: node.draft.prompt }
  model.value = node.draft.prompt
  const field = event.target as HTMLTextAreaElement
  await nextTick()
  if (direction === 'past') field.setSelectionRange(...step.selection)
  else field.setSelectionRange(0, 0)
}
const options = computed<MentionOption[]>(() => {
  const canvas = studio.canvasMentionOptions(props.projectId, props.nodeId)
  return [
    ...canvas,
    ...characters.saved.map((character) =>
      studio.assetMentionOption(props.projectId, props.nodeId, characterAsset(character)),
    ),
    ...studio.library.map((item) =>
      studio.assetMentionOption(props.projectId, props.nodeId, {
        id: item.id,
        kind: item.mediaType === 'video' ? 'video' : 'image',
        mediaType: item.mediaType, posterUrl: item.posterUrl, durationS: item.durationS,
        name: item.name,
        handle: handleFromName(item.name),
        url: item.url,
      }),
    ),
  ]
})
const editingMention = shallowRef<ReturnType<typeof mentionAt>>(null)
const mentionWarning = computed(() => {
  const current = editingMention.value
  const hasMatch = current && options.value.some(option => `${option.name} ${option.handle}`.toLocaleLowerCase().includes(current.query.toLocaleLowerCase()))
  const text = current && hasMatch ? model.value.slice(0, current.start) + model.value.slice(current.end) : model.value
  return studio.promptReferenceError(props.projectId, props.nodeId, text)
})
const warningHandle = computed(() => mentionWarning.value.match(/@[\p{L}\p{M}\p{N}_-]+/u)?.[0] ?? '@')
function insert(option: MentionOption, range: { start: number; end: number }) {
  if (option.asset) {
    const result = studio.mentionAsset(
      props.projectId,
      props.nodeId,
      option.asset,
      model.value,
      range,
    )
    if (result.ok) model.value = result.text
    else toast.error(t(result.error))
  } else {
    const text = insertMention(model.value, range, option.handle).text
    if (studio.mentionReference(props.projectId, props.nodeId, option.nodeId ?? option.id, text, option.takeId))
      model.value = text
    else toast.error(t('This reference cannot be connected to this generator.'))
  }
}
async function createCharacter(range: { start: number; end: number }) {
  emit('commit')
  let character
  try {
    character = await characters.createAsync()
  } catch (cause) {
    toast.error(t(cause instanceof Error ? cause.message : 'Could not create character.'))
    return
  }
  navigateTo({
    path: `/characters/${character.id}`,
    query: { project: props.projectId, node: props.nodeId, end: range.end },
  })
}
function close() {
  expanded.value = false
}
watch(expanded, (open) => {
  if (!open) emit('commit')
})
</script>

<template>
  <div class="generator-prompt" @pointerdown.stop>
    <div class="prompt-heading">
      <label :for="`prompt-${nodeId}`">{{ t('Prompt') }}</label>
      <button
        class="expand-prompt"
        :aria-label="t('Expand prompt')"
        :title="t('Expand prompt')"
        @click="expanded = true"
      >
        <Maximize2 class="size-3" /><span>{{ t('Expand') }}</span>
      </button>
    </div>
    <PromptField
      :id="`prompt-${nodeId}`"
      v-model="model"
      :options="options"
      @commit="$emit('commit')"
      @edit="forgetClear"
      @cleared="rememberClear"
      @history="travelClear"
      @submit="$emit('submit')"
      @mention="insert"
      @mention-state="editingMention = $event"
      @create-character="createCharacter"
    />
    <p v-if="mentionWarning" class="mention-warning" role="status"><strong>{{ warningHandle }}</strong> {{ locale === 'uk' ? 'не підключено. Виберіть референс зі списку @ або з’єднайте його картку.' : 'is not connected. Pick a reference from the @ list or connect its card.' }}</p>
    <VModal
      v-model:open="expanded"
      :title="t('Edit prompt')"
      wide
      :initial-focus="`expanded-prompt-${nodeId}`"
    >
      <p class="prompt-help">{{ t('Use') }} <kbd>@</kbd> {{ t('to choose a character or reference.') }}</p>
      <PromptField
        :id="`expanded-prompt-${nodeId}`"
        v-model="model"
        :options="options"
        expanded
        @dismiss="close"
        @commit="$emit('commit')"
        @edit="forgetClear"
        @cleared="rememberClear"
        @history="travelClear"
        @submit="$emit('submit')"
        @mention="insert"
      @mention-state="editingMention = $event"
        @create-character="createCharacter"
      />
      <div class="prompt-dialog-footer">
        <span>{{ t('Changes are kept as you edit') }}</span
        ><button class="prompt-done" @click="close">{{ t('Done') }}</button>
      </div>
    </VModal>
  </div>
</template>

<style scoped>
.mention-warning { margin-top: 8px; color: var(--ink-2); font-size: 11px; line-height: 1.5; }
.prompt-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 18px;
  color: var(--ink-2);
  font-size: 11px;
  font-weight: 500;
}
.expand-prompt {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 5px;
  margin-right: -5px;
  border-radius: 5px;
  color: var(--ink-3);
  font-size: 10px;
}
.expand-prompt:hover,
.expand-prompt:focus-visible {
  background: var(--surface-3);
  color: var(--ink);
}
.prompt-help {
  color: var(--ink-2);
  font-size: 13px;
  line-height: 1.6;
}
.prompt-help kbd {
  padding: 1px 4px;
  background: var(--surface-3);
  border-radius: 4px;
  color: var(--ink);
}
.prompt-dialog-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-top: 16px;
}
.prompt-dialog-footer > span {
  color: var(--ink-3);
  font-size: 11px;
}
.prompt-done {
  padding: 8px 20px;
  border-radius: 8px;
  background: var(--sage-button-bg, #bed4c3);
  color: var(--sage-button-ink, #14231a);
  font-size: 13px;
  font-weight: 600;
}
.prompt-done:hover {
  background: var(--sage-button-hover, #cee3d3);
}
.prompt-dialog-footer { flex-wrap: wrap; }
.prompt-dialog-footer > span { flex: 1 1 180px; }
.prompt-done { flex-shrink: 0; margin-left: auto; }

</style>
