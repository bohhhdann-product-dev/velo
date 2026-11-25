<script setup lang="ts">
import { Image as ImageIcon, Clapperboard, Play, Plus, X, Volume2, VolumeX } from 'lucide-vue-next'
import NodeFrame from './NodeFrame.vue'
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
import { capabilitiesForModel, imageModelIds } from '~/entities/studio/generation'
import { toast } from 'vue-sonner'
import { useBillingStore } from '~/stores/billing'
import { formatTokens } from '~/entities/billing/types'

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
}>()

const studio = useStudioStore()
const billing = useBillingStore()
const capabilities = computed(() => capabilitiesForModel(studio.generationCapabilities, props.node.draft))
const supportsSound = computed(() => props.node.draft.mode === 'video' && capabilities.value.sound)
const submission = computed(() => studio.generationSubmissions[props.node.id])
async function reloadCanvas() {
  try { await studio.reloadProject(props.projectId) }
  catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Could not reload the canvas.') }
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
  if (!studio.live) return options
  const available = props.node.draft.mode === 'image' ? imageModelIds(studio.generationCapabilities) : studio.generationCapabilities.videoModels
  return options.map((option) => {
    const caps = capabilitiesForModel(studio.generationCapabilities, { modelId: option.value })
    // Drafts can be prepared before a provider is funded or enabled; Generate owns the access gate.
    const disabled = !available.includes(option.value)
    return { ...option, disabled, reason: disabled ? 'This model is unavailable.' : !caps.enabled ? caps.reason ?? undefined : undefined }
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
  label: n === 1 ? '1 output' : `${n} outputs`,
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
  if (activeTakes.value) return 'Generation in progress'
  if (inputState.value.count > referenceLimit.value)
    return `Remove extra references (maximum ${referenceLimit.value})`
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
      `${node.draft.mode === 'image' ? 'Image' : 'Video'} generator #${node.number ?? 1}`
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
        <span>References</span
        ><span
          >{{ node.draft.mode === 'video' ? inputState.count : references.length }} /
          {{ referenceLimit }}{{ node.draft.mode === 'video' ? ' inputs' : '' }}</span
        >
      </div>
      <div class="reference-strip" @pointerdown.stop @wheel.stop>
        <div v-for="ref in references" :key="ref.edgeId" class="reference-thumb" :title="ref.name">
          <img :src="ref.url" :alt="ref.name" draggable="false" />
          <button
            :aria-label="`Disconnect ${ref.name}`"
            @click.stop="studio.disconnect(projectId, ref.edgeId)"
          >
            <X class="size-2.5" />
          </button>
        </div>
        <button
          class="add-reference"
          :disabled="referencePickerDisabled"
          :title="!supportsReferences ? 'This model does not support reference images.' : !mixedFrames && hasFrames ? 'Disconnect frame inputs to use references' : 'Choose an image'"
          aria-label="Add a reference"
          @click.stop="$emit('pickReference')"
        >
          <Plus class="size-4" />
        </button>
        <span v-if="!references.length" class="reference-hint"
          >{{ studio.live && node.draft.mode === 'video' && !capabilities.characterVideo ? 'People need BytePlus-verified assets.' : 'Add an image to guide your result' }}</span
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
          :title="!supportsFrames ? 'This model does not support start/end frames.' : !mixedFrames && references.length ? 'Disconnect references to use frame inputs' : undefined"
          @click="$emit('pickReference', slot)"
        >
          <span class="frame-thumbnail"
            ><img v-if="frame(slot)" :src="frame(slot)!.url" alt="" /><ImageIcon
              v-else
              class="size-4"
          /></span>
          <span
            >{{ slot === 'start' ? 'Start image' : 'End image'
            }}<small>{{
              slot === 'start' ? (inputState.approximate ? 'Starts close to it, not exactly' : 'Exact opening frame')
                : (!mixedFrames && !frame('start') ? 'Add a start image first' : inputState.approximate || !frame('start') ? 'Ends close to it, not exactly' : 'Exact closing frame')
            }}</small></span
          >
        </button>
        <button
          v-if="frame(slot)"
          class="icon-button"
          :aria-label="`Remove ${slot} image`"
          @click="clearFrame(slot)"
        >
          <X class="size-3" />
        </button>
        <Plus v-else class="size-3.5 text-ink-3" />
      </div>
    </div>
    <PromptEditor
      v-model="promptText"
      :project-id="projectId"
      :node-id="node.id"
      @commit="commitPrompt"
      @submit="run"
    />
    <div class="generator-model" @pointerdown.stop>
      <span>Model</span>
      <ModelPicker
        :mode="node.draft.mode"
        :model-value="node.draft.modelId"
        :options="modelOptions"
        @update:model-value="update({ modelId: $event })"
      />
      <button v-if="supportsSound" type="button" class="sound-toggle"
        :aria-pressed="node.draft.sound !== false" @click="update({ sound: node.draft.sound === false })">
        <component :is="node.draft.sound === false ? VolumeX : Volume2" class="size-3.5" aria-hidden="true" />
        {{ node.draft.sound === false ? 'Sound off' : 'Sound on' }}
      </button>
    </div>
    <div class="generator-settings" @pointerdown.stop>
      <div class="setting">
        <span>Format</span
        ><span v-if="exactFrames && node.draft.modelId.startsWith('seedance-2-')" class="fixed-parameter">From first frame</span><VPillMenu
          v-else
          :model-value="node.draft.aspect"
          :options="aspectOptions"
          label="Aspect ratio"
          @update:model-value="update({ aspect: $event })"
        />
      </div>
      <div class="setting">
        <span>Quality</span>
        <VPillMenu
          v-if="node.draft.mode === 'image'"
          :model-value="node.draft.imageQuality"
          :options="imageQualityOptions"
          label="Quality"
          @update:model-value="update({ imageQuality: $event })"
        />
        <span v-else-if="node.draft.trial" class="fixed-parameter">480p</span>
        <VPillMenu
          v-else
          :model-value="node.draft.videoQuality"
          :options="videoQualityOptions"
          label="Quality"
          @update:model-value="update({ videoQuality: $event })"
        />
      </div>
      <div class="setting">
        <span>Outputs</span
        ><VPillMenu
          :model-value="node.draft.count"
          :options="countOptions"
          label="Outputs"
          @update:model-value="update({ count: $event })"
        />
      </div>
    </div>
    <div v-if="node.draft.mode === 'video'" class="video-options" @pointerdown.stop>
      <span class="text-ink-2">{{ node.draft.trial ? 4 : node.draft.durationS }}s</span>
      <VSlider
        v-if="!node.draft.trial"
        :model-value="node.draft.durationS"
        :min="studio.live ? capabilities.videoDuration.min : DURATION.min"
        :max="studio.live ? capabilities.videoDuration.max : model.maxDuration"
        :step="studio.live ? capabilities.videoDuration.step : 1"
        @update:model-value="update({ durationS: $event })"
      />
      <span v-else class="text-ink-3">Quick preview</span>
      <button
        v-if="!studio.live || node.draft.trial"
        role="switch"
        :aria-checked="node.draft.trial"
        aria-label="Trial generation: 4 seconds at 480p"
        class="trial-toggle"
        @click="update({ trial: !node.draft.trial })"
      >
        Trial<span :class="{ on: node.draft.trial }"><i /></span>
      </button>
    </div>
    <div class="generation-price" @pointerdown.stop>
      <div><span>{{ node.draft.count }} {{ node.draft.count === 1 ? 'output' : 'outputs' }}</span><strong>{{ price === null ? 'Pricing pending' : `${formatTokens(price)} tokens` }}</strong></div>
      <p v-if="quote?.referenceSurchargeTokens">Includes {{ formatTokens(quote.referenceSurchargeTokens * node.draft.count) }} tokens for additional references.</p>
      <p v-else-if="quote && (references.length || hasFrames)">{{ node.draft.mode === 'image' && node.draft.modelId === 'seedream-5-pro' ? 'First reference included.' : 'Image references included.' }}</p>
      <NuxtLink v-if="insufficientTokens && studio.live" to="/billing" class="generation-buy">You need {{ formatTokens(price! - studio.tokens) }} more tokens · Buy tokens</NuxtLink>
      <p v-if="!quote">This model will be available once its price is confirmed.</p>
    </div>
    <div class="generator-footer" @pointerdown.stop>
      <span class="generation-note" :title="blocked || undefined"
        ><span v-if="activeTakes" class="busy-dot" />{{
          submission?.status === 'unconfirmed' ? 'Request unconfirmed. Check its receipt; no new job will be submitted.' : activeTakes ? (studio.generationPollError || `Creating ${activeTakes} ${activeTakes === 1 ? 'output' : 'outputs'}`) : blocked || submission?.message || 'Ready when you are'
        }}</span
      >
      <button
        class="generate-button"
        :disabled="Boolean(blocked) || (submission?.status !== 'unconfirmed' && !promptText.trim() && !references.length && !hasFrames)"
        :title="blocked || undefined"
        @click.stop="run"
      >
        <Play class="size-3.5" /> {{ submission?.status === 'unconfirmed' ? 'Check request' : submission?.status === 'submitting' ? 'Submitting…' : activeTakes ? 'Creating…' : 'Generate' }}
      </button>
      <button v-if="submission?.status === 'expired'" class="text-xs underline" @click="reloadCanvas">Reload saved canvas</button>
    </div>
    <template #ports>
      <button
        class="node-port input-port"
        :style="{ top: `${inPort(node).y - node.y - 8}px` }"
        data-port="in"
        :data-node-id="node.id"
        :aria-disabled="referencePickerDisabled"
        aria-label="Choose reference input"
        title="Choose a reference · or drop a connection here"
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
        :aria-label="`Choose ${slot} frame`"
        @click.stop="!framePickerDisabled && $emit('pickReference', slot)"
      />
      <span
        class="node-port output-port"
        :style="{ top: `${outPort(node).y - node.y - 8}px` }"
      />
    </template>
  </NodeFrame>
</template>

<style scoped>
.sound-toggle { display: inline-flex; align-items: center; gap: 5px; padding: 6px 8px; border: 1px solid var(--line); border-radius: 6px; font-size: 11px; color: var(--ink-2); white-space: nowrap; }
.sound-toggle:hover { color: var(--ink); border-color: var(--line-strong); }
.generation-price { padding: 12px 16px; border-top: 1px solid var(--line); }
.generation-price > div { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 12px; }
.generation-price > div > span { color: var(--ink-2); }
.generation-price strong { font-weight: 500; font-variant-numeric: tabular-nums; }
.generation-price p { color: var(--ink-2); font-size: 11px; line-height: 1.5; margin: 6px 0 0; }
.generation-buy { display: block; color: var(--accent); text-decoration: underline; text-underline-offset: 3px; font-size: 12px; margin-top: 8px; line-height: 1.5; }
</style>
