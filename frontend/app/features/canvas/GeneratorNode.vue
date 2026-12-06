<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { Image as ImageIcon, Clapperboard, Play, Plus, X } from 'lucide-vue-next'
import HoverVideo from '~/shared/media/HoverVideo.vue'
import NodeFrame from './NodeFrame.vue'
import SceneReferences from './SceneReferences.vue'
import FilmSetup from './FilmSetup.vue'
import PromptEditor from './PromptEditor.vue'
import ModelPicker from '~/shared/ui/ModelPicker.vue'
import VPillMenu from '~/shared/ui/VPillMenu.vue'
import VSlider from '~/shared/ui/VSlider.vue'
import type { GeneratorNode } from '~/entities/studio/types'
import {
  ASPECTS,
  COUNTS,
  DURATION,
  IMAGE_QUALITIES,
  IMAGE_MODELS,
  imageModel,
  LIVE_VIDEO_MODELS,
  VIDEO_MODELS,
  videoModel,
  VIDEO_QUALITIES,
} from '~/entities/studio/catalog'
import { GENERATOR_W, clampScale, inPort, outPort } from '~/entities/studio/geometry'
import { useStudioStore } from '~/stores/studio'
import { capabilitiesForModel, imageModelIds, normalizeModelDraft } from '~/entities/studio/generation'
import { toast } from 'vue-sonner'
import { useBillingStore } from '~/stores/billing'
import { formatTokens } from '~/entities/billing/types'
import { quoteGeneration } from '~/entities/studio/pricing'

const props = defineProps<{
  node: GeneratorNode
  projectId: string
  selected: boolean
}>()

const emit = defineEmits<{
  remove: []
  run: []
  pickReference: [slot?: 'start' | 'end']
  rename: [title: string]
  resizeStep: [delta: number]
  continue: []
}>()

const studio = useStudioStore()
const billing = useBillingStore()
const capabilities = computed(() => capabilitiesForModel(studio.generationCapabilities, props.node.draft))
let quoteTimer: ReturnType<typeof setTimeout> | undefined
watch(() => studio.videoQuoteKey(props.projectId, props.node.id), key => {
  clearTimeout(quoteTimer)
  if (key) quoteTimer = setTimeout(() => { void studio.refreshVideoQuote(props.projectId, props.node.id) }, 200)
}, { immediate: true })
onBeforeUnmount(() => clearTimeout(quoteTimer))
const submission = computed(() => studio.generationSubmissions[props.node.id])
async function reloadCanvas() {
  try { await studio.reloadProject(props.projectId) }
  catch (cause) { toast.error(t(cause instanceof Error ? cause.message : 'Could not reload the canvas.')) }
}
const promptText = shallowRef(props.node.draft.prompt)
watch(
  () => props.node.draft.prompt,
  (value) => {
    promptText.value = value
  },
)
function commitPrompt() {
  if (promptText.value !== props.node.draft.prompt) update({ prompt: promptText.value })
}

watch(promptText, () => {
  if (studio.live) commitPrompt()
})

function run() {
  if (submission.value?.status === 'unconfirmed') { emit('run'); return }
  if (
    blocked.value ||
    (!promptText.value.trim() && !references.value.length && !hasFrames.value)
  )
    return
  commitPrompt()
  emit('run')
}

const modelOptions = computed(() => {
  const options = props.node.draft.mode === 'image' ? IMAGE_MODELS : studio.live ? LIVE_VIDEO_MODELS : VIDEO_MODELS
  const available = props.node.draft.mode === 'image' ? imageModelIds(studio.generationCapabilities) : studio.generationCapabilities.videoModels
  return options.map((option) => {
    const caps = capabilitiesForModel(studio.generationCapabilities, { modelId: option.value })
    const candidate = { ...props.node.draft, modelId: option.value }
    const normalized = studio.live ? normalizeModelDraft(candidate, studio.generationCapabilities) : {
      ...candidate, durationS: Math.min(candidate.durationS, videoModel(candidate).maxDuration),
    }
    const modelQuote = option.value === props.node.draft.modelId ? quote.value : studio.live && studio.hasVideoReferences(props.projectId, props.node.id) ? null : quoteGeneration(
      normalized, props.node.draft.mode === 'video' ? inputState.value.count : studio.project(props.projectId)?.edges.filter(edge => edge.to === props.node.id).length ?? 0, studio.live ? billing.wallet?.discountPercent ?? 0 : 0,
    )
    // Settings/discount/reference costs use the same quote function as admission.
    // Runtime-billed models stay unpriced until the provider confirms a rate.
    const disabled = studio.live && !available.includes(option.value)
    return { ...option, disabled, tokens: modelQuote?.totalTokens ?? null,
      count: normalized.count, duration: normalized.mode === 'video' ? normalized.trial ? 4 : normalized.durationS : undefined, quality: normalized.mode === 'image' ? normalized.imageQuality.toUpperCase() : normalized.videoQuality,
      reason: disabled ? 'This model is unavailable.' : studio.live && !caps.enabled ? caps.reason ?? undefined
        : studio.live && studio.hasVideoReferences(props.projectId, props.node.id) && option.value !== props.node.draft.modelId
          ? (locale.value === 'uk' ? 'Оберіть модель, щоб підтвердити ціну з відеореференсами.' : 'Select this model to confirm its video reference price.') : undefined }
  })
})
const aspectOptions = computed(() => studio.live ? ASPECTS.filter((option) => capabilities.value.aspects.includes(option.value)) : ASPECTS)
const imageQualityOptions = computed(() => studio.live ? IMAGE_QUALITIES.filter((option) => capabilities.value.imageQualities.includes(option.value)) : IMAGE_QUALITIES)
const videoQualityOptions = computed(() => studio.live ? VIDEO_QUALITIES.filter((option) => capabilities.value.videoQualities.includes(option.value)) : VIDEO_QUALITIES)
const model = computed(() => videoModel(props.node.draft))
function update(patch: Partial<GeneratorNode['draft']>) {
  studio.updateDraft(props.projectId, props.node.id, patch)
}
function frame(slot: 'start' | 'end') {
  const p = studio.project(props.projectId)
  const edge = p?.edges.find((e) => e.to === props.node.id && e.slot === slot)
  return edge ? studio.sourceMedia(props.projectId, edge.from, edge.takeId) : null
}
function clearFrame(slot: 'start' | 'end') {
  const edge = studio
    .project(props.projectId)
    ?.edges.find((e) => e.to === props.node.id && e.slot === slot)
  if (edge) studio.disconnect(props.projectId, edge.id)
}

const countOptions = computed(() => (studio.live ? capabilities.value.counts : COUNTS).map((n) => ({
  value: n,
  label: n === 1 ? t('1 output') : t('{count} outputs', { count: n }),
  shortLabel: `× ${n}`,
})))

const references = computed(() => studio.connectedReferences(props.projectId, props.node.id))

const quote = computed(() => studio.generationQuote(props.projectId, props.node.id))
const price = computed(() => quote.value?.totalTokens ?? null)
const insufficientTokens = computed(() => price.value !== null && (!studio.live || billing.wallet) && price.value > studio.tokens)

const activeTakes = computed(() => studio.activeCount(props.projectId, props.node.id))
const hasFrames = computed(() => Boolean(frame('start') || frame('end')))
const inputState = computed(() => studio.generatorInputState(props.projectId, props.node.id))
const mixedFrames = computed(() => props.node.draft.mode === 'video' && capabilities.value.mixedFrames)
const exactFrames = computed(() => hasFrames.value && !inputState.value.approximate)
const supportsFrames = computed(() => props.node.draft.mode === 'video' && (!studio.live || capabilities.value.referenceModes.includes('start-end')))
const supportsReferences = computed(() => !studio.live || capabilities.value.referenceModes.includes('images'))
const referenceLimit = computed(() =>
  studio.live ? (props.node.draft.mode === 'image' ? capabilities.value.maxImageReferences : capabilities.value.maxVideoReferences) : props.node.draft.mode === 'image' ? imageModel(props.node.draft).maxReferences : model.value.maxReferences,
)
const referencePickerDisabled = computed(() => !supportsReferences.value || (!mixedFrames.value && hasFrames.value)
  || (!mixedFrames.value && references.value.length >= referenceLimit.value))
const framePickerDisabled = computed(() => !supportsFrames.value || (!mixedFrames.value && references.value.length > 0))
const blocked = computed(() => {
  if (studio.live) {
    if (submission.value?.status === 'submitting') return 'Submitting generation…'
    if (submission.value?.status === 'expired') return submission.value.message || 'Reload the saved canvas to reconcile this request.'
    if (submission.value?.status === 'unconfirmed') return ''
    return studio.generationBlocked(props.projectId, props.node.id)
  }
  const invalidInput = studio.project(props.projectId)?.edges.filter(edge => edge.to === props.node.id)
    .map(edge => studio.connectionError(props.projectId, edge.from, props.node.id, edge.slot, edge.takeId, edge.id)).find(Boolean)
  if (invalidInput) return invalidInput
  if (activeTakes.value) return 'Generation in progress'
  if (inputState.value.count > referenceLimit.value)
    return t('Remove extra references (maximum {count})', { count: referenceLimit.value })
  if (!mixedFrames.value && frame('end') && !frame('start')) return 'Add a start image first'
  const mentionError = studio.promptReferenceError(
    props.projectId,
    props.node.id,
    promptText.value,
  )
  if (mentionError) return mentionError
  if (price.value === null) return 'Pricing is being confirmed for this model.'
  if (insufficientTokens.value) return 'Not enough tokens'
  return ''
})

</script>

<template>
  <NodeFrame
    :title="
      node.title ??
      t(node.draft.mode === 'image' ? 'Image generator #{count}' : 'Video generator #{count}', { count: node.number ?? 1 })
    "
    :icon="node.draft.mode === 'image' ? ImageIcon : Clapperboard"
    :selected="selected"
    :width="GENERATOR_W * clampScale(node.scale ?? 1)"
    :content-scale="clampScale(node.scale ?? 1)"
    @remove="$emit('remove')"
    @rename="$emit('rename', $event)"
    @resize-step="$emit('resizeStep', $event)"
  >
    <section class="generator-references">
      <div class="field-heading">
        <span>{{ t('References') }}</span
        ><span
          >{{ node.draft.mode === 'video' ? inputState.count : references.length }} /
          {{ referenceLimit }}{{ node.draft.mode === 'video' ? t(' inputs') : '' }}</span
        >
      </div>
      <div class="reference-strip" @pointerdown.stop @wheel.stop>
        <div v-for="ref in references" :key="ref.edgeId" class="reference-thumb" :title="ref.name">
          <HoverVideo v-if="ref.mediaType === 'video'" :src="ref.url" :poster="ref.posterUrl" :label="ref.name" />
          <img v-else :src="ref.url" :alt="ref.name" draggable="false" />
          <button
            :aria-label="t('Disconnect {name}', { name: ref.name })"
            @click.stop="studio.disconnect(projectId, ref.edgeId)"
          >
            <X class="size-2.5" />
          </button>
        </div>
        <button
          class="add-reference"
          :disabled="referencePickerDisabled"
          :title="!supportsReferences ? t('This model does not support reference images.') : !mixedFrames && hasFrames ? t('Disconnect frame inputs to use references') : t('Choose an image')"
          :aria-label="t('Add a reference')"
          @click.stop="$emit('pickReference')"
        >
          <Plus class="size-4" />
        </button>
        <span v-if="!references.length" class="reference-hint"
          >{{ studio.live && node.draft.mode === 'video' && !capabilities.characterVideo ? t('People need BytePlus-verified assets.') : t('Add an image to guide your result') }}</span
        >
      </div>
    </section>
    <div v-if="supportsFrames || hasFrames" class="frame-inputs">
      <div
        v-for="slot in ['start', 'end'] as const"
        :key="slot"
        class="frame-input"
        @pointerdown.stop
      >
        <button
          class="frame-picker"
          :disabled="framePickerDisabled"
          :title="!supportsFrames ? t('This model does not support start/end frames.') : !mixedFrames && references.length ? t('Disconnect references to use frame inputs') : undefined"
          @click="$emit('pickReference', slot)"
        >
          <span class="frame-thumbnail"
            ><img v-if="frame(slot)" :src="frame(slot)!.url" alt="" /><ImageIcon
              v-else
              class="size-4"
          /></span>
          <span
            >{{ slot === 'start' ? t('Start image') : t('End image')
            }}<small>{{
              slot === 'start' ? (inputState.approximate ? t('Starts close to it, not exactly') : t('Exact opening frame'))
                : (!mixedFrames && !frame('start') ? t('Add a start image first') : inputState.approximate || !frame('start') ? t('Ends close to it, not exactly') : t('Exact closing frame'))
            }}</small></span
          >
        </button>
        <button
          v-if="frame(slot)"
          class="icon-button"
          :aria-label="t(slot === 'start' ? 'Remove start image' : 'Remove end image')"
          @click="clearFrame(slot)"
        >
          <X class="size-3" />
        </button>
        <Plus v-else class="size-3.5 text-ink-3" />
      </div>
    </div>
    <SceneReferences v-if="node.draft.mode === 'video'" :node="node" :project-id="projectId" />
    <FilmSetup v-if="node.draft.mode === 'video'" :prompt="promptText" :duration="node.draft.trial ? 4 : node.draft.durationS"
      @apply="promptText = $event; commitPrompt()" />
    <button v-if="studio.live && studio.videoQuoteStates[node.id]?.status === 'error' && studio.hasVideoReferences(projectId, node.id)"
      type="button" class="mx-[18px] mb-3 text-xs text-ink-2 underline" @pointerdown.stop @click="studio.refreshVideoQuote(projectId, node.id)">
      {{ locale === 'uk' ? 'Перевірити ціну ще раз' : 'Check price again' }}
    </button>
    <PromptEditor
      v-model="promptText"
      :project-id="projectId"
      :node-id="node.id"
      @commit="commitPrompt"
      @submit="run"
    />
    <div class="generator-model" @pointerdown.stop>
      <span>{{ t('Model') }}</span>
      <ModelPicker
        :mode="node.draft.mode"
        :model-value="node.draft.modelId"
        :options="modelOptions"
        @update:model-value="update({ modelId: $event })"
      />
    </div>
    <div class="generator-settings" @pointerdown.stop>
      <div class="setting">
        <span>{{ t('Format') }}</span
        ><span v-if="exactFrames && node.draft.modelId.startsWith('seedance-2-')" class="fixed-parameter">{{ t('From first frame') }}</span><VPillMenu
          v-else
          :model-value="node.draft.aspect"
          :options="aspectOptions"
          :label="t('Aspect ratio')"
          @update:model-value="update({ aspect: $event })"
        />
      </div>
      <div class="setting">
        <span>{{ t('Quality') }}</span>
        <VPillMenu
          v-if="node.draft.mode === 'image'"
          :model-value="node.draft.imageQuality"
          :options="imageQualityOptions"
          :label="t('Quality')"
          @update:model-value="update({ imageQuality: $event })"
        />
        <span v-else-if="node.draft.trial" class="fixed-parameter">{{ t('480p') }}</span>
        <VPillMenu
          v-else
          :model-value="node.draft.videoQuality"
          :options="videoQualityOptions"
          :label="t('Quality')"
          @update:model-value="update({ videoQuality: $event })"
        />
      </div>
      <div class="setting">
        <span>{{ t('Outputs') }}</span
        ><VPillMenu
          :model-value="node.draft.count"
          :options="countOptions"
          :label="t('Outputs')"
          @update:model-value="update({ count: $event })"
        />
      </div>
    </div>
    <div v-if="node.draft.mode === 'video'" class="video-options" @pointerdown.stop>
      <span class="text-ink-2">{{ node.draft.trial ? 4 : node.draft.durationS }}{{ t('s') }}</span>
      <VSlider
        v-if="!node.draft.trial"
        :model-value="node.draft.durationS"
        :min="studio.live ? capabilities.videoDuration.min : DURATION.min"
        :max="studio.live ? capabilities.videoDuration.max : model.maxDuration"
        :step="studio.live ? capabilities.videoDuration.step : 1"
        @update:model-value="update({ durationS: $event })"
      />
      <span v-else class="text-ink-3">{{ t('Quick preview') }}</span>
      <button
        v-if="!studio.live || node.draft.trial"
        role="switch"
        :aria-checked="node.draft.trial"
        :aria-label="t('Trial generation: 4 seconds at 480p')"
        class="trial-toggle"
        @click="update({ trial: !node.draft.trial })"
      >
        {{ t('Trial') }}<span :class="{ on: node.draft.trial }"><i /></span>
      </button>
    </div>
    <div class="generation-price" @pointerdown.stop>
      <div><span>{{ node.draft.count === 1 ? t('1 output') : t('{count} outputs', { count: node.draft.count }) }}</span><strong>{{ price === null ? t('Pricing pending') : t('{count} tokens', { count: formatTokens(price, locale) }) }}</strong></div>
      <p v-if="quote?.referenceSurchargeTokens">{{ t('Includes {count} tokens for references.', { count: formatTokens(quote.referenceSurchargeTokens * node.draft.count, locale) }) }}</p>
      <p v-else-if="quote && (references.length || hasFrames)">{{ node.draft.mode === 'image' && node.draft.modelId === 'seedream-5-pro' ? t('First reference included.') : t('Image references included.') }}</p>
      <NuxtLink v-if="insufficientTokens && studio.live" to="/billing" class="generation-buy">{{ t('You need {count} more tokens · Buy tokens', { count: formatTokens(price! - studio.tokens, locale) }) }}</NuxtLink>
      <p v-if="!quote">{{ t('This model will be available once its price is confirmed.') }}</p>
    </div>
    <div class="generator-footer" @pointerdown.stop>
      <span class="generation-note" :title="blocked ? t(blocked) : undefined"
        ><span v-if="activeTakes" class="busy-dot" />{{
          submission?.status === 'unconfirmed' ? t('Request unconfirmed. Check its receipt; no new job will be submitted.') : activeTakes ? (studio.generationPollError ? t(studio.generationPollError) : t(activeTakes === 1 ? 'Creating {count} output' : 'Creating {count} outputs', { count: activeTakes })) : t(blocked || submission?.message || 'Ready when you are')
        }}</span
      >
      <button
        class="generate-button"
        :disabled="Boolean(blocked) || (submission?.status !== 'unconfirmed' && !promptText.trim() && !references.length && !hasFrames)"
        :title="blocked ? t(blocked) : undefined"
        @click.stop="run"
      >
        <Play class="size-3.5" /> {{ submission?.status === 'unconfirmed' ? t('Check request') : submission?.status === 'submitting' ? t('Submitting…') : activeTakes ? t('Creating…') : t('Generate') }}
      </button>
      <button v-if="submission?.status === 'expired'" class="generation-reload text-xs underline" @click="reloadCanvas">{{ t('Reload saved canvas') }}</button>
    </div>
    <template #ports>
      <button
        class="node-port input-port"
        :style="{ top: `${inPort(node).y - node.y - 8}px` }"
        data-port="in"
        :data-node-id="node.id"
        :aria-disabled="referencePickerDisabled"
        :aria-label="t('Choose reference input')"
        :title="t('Choose a reference · or drop a connection here')"
        @click.stop="!referencePickerDisabled && $emit('pickReference')"
      />
      <button
        v-for="slot in supportsFrames ? (['start', 'end'] as const) : []"
        :key="slot"
        class="node-port input-port"
        :style="{ top: `${inPort(node, slot).y - node.y - 8}px` }"
        data-port="in"
        :data-slot="slot"
        :data-node-id="node.id"
        :aria-disabled="framePickerDisabled"
        :aria-label="t(slot === 'start' ? 'Choose start frame' : 'Choose end frame')"
        @click.stop="!framePickerDisabled && $emit('pickReference', slot)"
      />
      <button
        class="node-port output-port"
        :style="{ top: `${outPort(node).y - node.y - 8}px` }"
        :aria-label="t('Continue from this generator')"
        :title="t('Continue with an image or video')"
        @pointerdown.stop
        @click.stop="$emit('continue')"
      />
    </template>
  </NodeFrame>
</template>

<style scoped>
.generator-model { display: grid; grid-template-columns: auto minmax(0, 1fr); height: auto; min-height: 54px; gap: 8px 12px; padding: 10px 16px; }
.generation-price { padding: 12px 16px; border-top: 1px solid var(--line); }
.generation-price > div { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 12px; }
.generation-price > div > span { color: var(--ink-2); }
.generation-price strong { font-weight: 500; font-variant-numeric: tabular-nums; }
.generation-price p { color: var(--ink-2); font-size: 11px; line-height: 1.5; margin: 6px 0 0; }
.generation-buy { display: block; color: var(--accent); text-decoration: underline; text-underline-offset: 3px; font-size: 12px; margin-top: 8px; line-height: 1.5; }
/* Text can grow without hiding a recovery action or its reason. */
.fixed-parameter { height: auto; min-height: 30px; padding-block: 5px; white-space: normal; overflow-wrap: anywhere; line-height: 1.35; }
.generator-footer { display: grid; grid-template-columns: minmax(0, 1fr) auto; height: auto; min-height: 60px; }
.generation-note { white-space: normal; overflow-wrap: anywhere; line-height: 1.5; text-overflow: clip; }
.generate-button { white-space: nowrap; }
.generate-button > svg { flex-shrink: 0; }
.generation-reload { grid-column: 1 / -1; justify-self: start; padding-block: 4px; text-align: left; overflow-wrap: anywhere; }
.generation-price > div { flex-wrap: wrap; gap: 4px 12px; }
.generation-price strong { margin-left: auto; }
.frame-thumbnail { flex-shrink: 0; }
.frame-picker { min-width: 0; }
.frame-picker > span:last-child { min-width: 0; }

</style>
