<script setup lang="ts">
import { toast } from 'vue-sonner'
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import {
  AudioLines,
  Clapperboard,
  ChevronLeft,
  ChevronRight,
  Crop,
  Download,
  Expand,
  Heart,
  Image as ImageIcon,
  Play,
  RotateCcw,
} from 'lucide-vue-next'
import TakeAudioDialog from '~/features/audio/TakeAudioDialog.vue'
import ReferenceReportDialog from './ReferenceReportDialog.vue'
import { useHoverPlayback } from '~/shared/media/useHoverPlayback'
import NodeFrame from './NodeFrame.vue'
import { takePointers } from '~/entities/studio/takes'
import type { TakeNode } from '~/entities/studio/types'
import { takeBodySize, clampScale } from '~/entities/studio/geometry'
import { useStudioStore } from '~/stores/studio'

const props = defineProps<{ node: TakeNode; selected: boolean }>()

defineEmits<{
  remove: []
  open: []
  editImage: []
  rename: [title: string]
  resizeStep: [delta: number]
  continue: []
  step: [delta: number]
}>()

const studio = useStudioStore()

const found = computed(() => studio.findTake(props.node.takeId))
const takes = computed(() => takePointers(props.node).filter((item) => studio.findTake(item.takeId)))
const takeIndex = computed(() => takes.value.findIndex((item) => item.takeId === props.node.takeId) + 1)
const take = computed(() => found.value?.take ?? null)
const generation = computed(() => found.value?.generation ?? null)

const body = computed(() => {
  const size = takeBodySize(generation.value?.draft.aspect ?? '1:1')
  const scale = clampScale(props.node.scale ?? 1)
  return { w: size.w * scale, h: size.h * scale }
})
const isVideo = computed(() => generation.value?.draft.mode === 'video')
const video = useTemplateRef<HTMLVideoElement>('video')
const mediaError = shallowRef(false)
const reportOpen = shallowRef(false)
const audioOpen = shallowRef(false)
const hoverPlayback = useHoverPlayback(pause)
watch(() => props.node.takeId, () => { mediaError.value = false; audioOpen.value = false; reportOpen.value = false })
function play(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  hoverPlayback.claim()
  void video.value?.play().catch(() => {})
}
function pause() {
  if (video.value) {
    video.value.pause()
    video.value.currentTime = 0
  }
}
const previewUrl = computed(() => (isVideo.value ? take.value?.posterUrl : take.value?.previewUrl ?? take.value?.url))
function prepareSilent() {
  if (!take.value) return
  const result = studio.prepareSilentTake(take.value.id)
  if (result.ok) toast.success(locale.value === 'uk' ? 'Чернетку без звуку відновлено. Перевірте ціну й натисніть «Створити» в генераторі.' : 'Silent draft restored. Review its price and select Generate in the generator.')
  else toast.error(t(result.error))
}
const downloadUrl = computed(() => take.value?.assetId ? `/api/assets/${encodeURIComponent(take.value.assetId)}/file?variant=source` : take.value?.url)
</script>

<template>
  <NodeFrame
    :title="
      node.title ??
      `${isVideo ? t('Video') : t('Image')} ${(generation?.takes.findIndex((t) => t.id === node.takeId) ?? 0) + 1}`
    "
    :icon="isVideo ? Clapperboard : ImageIcon"
    :selected="selected"
    :width="body.w"
    @remove="$emit('remove')"
    @rename="$emit('rename', $event)"
    @resize-step="$emit('resizeStep', $event)"
  >
    <div
      class="group/take relative overflow-hidden rounded-[19px] bg-surface-2"
      :class="{ 'take-selected': selected }"
      @dblclick.stop="take?.status === 'done' && $emit('open')"
      @pointerenter="play"
      @pointerleave="$event.pointerType !== 'touch' && pause()"
      :style="{ width: `${body.w - 2}px`, height: `${body.h}px` }"
    >
      <template v-if="take && generation">
        <!-- queued / running -->
        <div
          v-if="take.status === 'queued' || take.status === 'running'"
          class="vela-shimmer absolute inset-0 flex flex-col items-center justify-center gap-2"
        >
          <span
            class="size-4.5 rounded-full border-2 border-ink-3 border-t-transparent"
            :class="take.status === 'running' ? 'animate-spin' : 'opacity-40'"
          />
          <span class="text-[11px] font-medium text-ink-2">
            {{ isVideo ? (take.status === 'queued' ? (locale === 'uk' ? 'Відео в черзі' : 'Video queued') : (locale === 'uk' ? 'Створюємо відео…' : 'Generating video…')) : (take.status === 'queued' ? t('Queued') : t('Generating…')) }}
          </span>
        </div>

        <!-- failed -->
        <div
          v-else-if="take.status === 'failed' || take.status === 'unknown'"
          class="take-failure absolute inset-0 flex flex-col items-center gap-2.5 p-3 text-center"
          tabindex="0" @pointerdown.stop @keydown.stop @wheel.stop
        >
          <strong v-if="take.refusal" class="text-xs">{{ take.refusal === 'sound' ? (locale === 'uk' ? 'Звук відхилено' : 'Sound refused') : take.refusal === 'reference' ? (locale === 'uk' ? 'Референс відхилено' : 'Reference refused') : (locale === 'uk' ? 'Заблоковано модерацією' : 'Blocked by moderation') }}</strong>
          <p v-if="take.refusal === 'sound'" class="text-[11px] leading-snug text-ink-2">{{ locale === 'uk' ? 'Модель відхилила звукову доріжку. Можна підготувати цей запит без звуку, а потім переглянути ціну.' : 'The model refused the audio track. Prepare this take without sound, then review its price.' }}</p>
          <p v-else-if="take.refusal" class="text-[11px] leading-snug text-ink-2">{{ locale === 'uk' ? 'Модель відхилила цей запит. Змініть промпт або референси перед новою спробою.' : 'The model refused this take. Change the prompt or references before trying again.' }}</p>
          <span v-else class="text-[11px] leading-snug text-ink-2">{{
            t(take.errorMessage ?? (take.status === 'unknown' ? t('Provider outcome unconfirmed. No automatic resubmission.') : t('Generation failed.')))
          }}</span>
          <button v-if="studio.live && take.refusal && take.refusal !== 'sound'" type="button" class="text-xs underline" @click.stop="reportOpen = true">{{ locale === 'uk' ? 'Повідомити про референс' : 'Report reference' }}</button>
          <button v-if="take.status === 'failed' && take.refusal === 'sound'" type="button" class="text-xs underline" @click.stop="prepareSilent">{{ locale === 'uk' ? 'Підготувати без звуку' : 'Prepare without sound' }}</button>
          <button
            v-if="!studio.live && take.status === 'failed' && take.refusal !== 'sound'"
            type="button"
            class="inline-flex h-7 items-center gap-1 rounded-full border border-line bg-surface px-3 text-[12px] font-medium transition-colors hover:border-line-strong"
            @pointerdown.stop
            @click.stop="studio.retryTake(take.id)"
          >
            <RotateCcw class="size-3" />
            {{ t('Retry') }}
          </button>
          <button v-if="studio.live && take.status === 'unknown'" class="text-xs underline" @pointerdown.stop @click.stop="studio.refreshGenerations()">{{ t('Check status') }}</button>
        </div>

        <!-- done -->
        <template v-else>
          <video
            v-if="isVideo && take.url"
            ref="video"
            :src="take.url"
            :poster="take.posterUrl ?? undefined"
            muted
            loop
            playsinline
            preload="metadata"
            class="size-full object-cover"
            @error="mediaError = true"
          />
          <span v-if="isVideo && take.url" class="video-badge"><Clapperboard :size="11" />{{ t('Video') }} · {{ generation.draft.durationS }}{{ t('s') }}</span>
          <span
            v-if="mediaError"
            class="absolute inset-0 flex items-center justify-center bg-surface-2 text-xs text-ink-2"
            >{{ t('Preview unavailable · open to retry') }}</span
          >
          <img
            v-if="(!isVideo || mediaError) && previewUrl"
            :src="previewUrl"
            alt=""
            draggable="false"
            class="size-full object-cover"
          />
          <span
            v-if="isVideo"
            class="pointer-events-none absolute inset-0 flex items-center justify-center group-hover/take:opacity-0"
          >
            <span
              class="flex size-9 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm"
            >
              <Play class="ml-0.5 size-4 fill-white text-white" />
            </span>
          </span>

          <div
            class="take-actions absolute inset-x-0 top-0 flex items-center justify-end gap-1 p-2"
            @pointerdown.stop
          >
            <button v-if="studio.live && isVideo && take.status === 'done' && take.assetId" type="button"
              class="take-action flex size-7 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm hover:bg-black/70"
              :aria-label="locale === 'uk' ? 'Покращити звук' : 'Improve audio'" :title="locale === 'uk' ? 'Покращити звук' : 'Improve audio'"
              @click.stop="audioOpen = true"><AudioLines class="size-3.5" /></button>
            <button
              v-if="!isVideo && take.status === 'done' && take.url"
              type="button"
              class="take-action flex size-7 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm hover:bg-black/70"
              :aria-label="t('Edit image copy')"
              :title="t('Crop or resize a copy')"
              @click.stop="$emit('editImage')"
            ><Crop class="size-3.5" /></button>
            <button
              type="button"
              class="take-action flex size-7 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm hover:bg-black/70"
              :class="{ 'is-favorite': take.favorite }"
              :aria-pressed="take.favorite"
              :disabled="studio.favoritePending[take.id]"
              :aria-label="take.favorite ? t('Remove from favorites') : t('Save to favorites')"
              @click.stop="studio.toggleFavorite(take.id)"
            >
              <Heart
                class="size-3.5"
                :class="take.favorite ? 'fill-[#ff453a] text-[#ff453a]' : ''"
              />
            </button>
            <a
              v-if="take.url"
              :href="downloadUrl ?? undefined"
              :aria-label="t('Download output')"
              download
              class="take-action flex size-7 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm hover:bg-black/70"
              @click.stop
            >
              <Download class="size-3.5" />
            </a>
            <button
              type="button"
              class="take-action flex size-7 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm hover:bg-black/70"
              :aria-label="t('Open preview')"
              @click.stop="$emit('open')"
            >
              <Expand class="size-3.5" />
            </button>
          </div>
        </template>
      </template>
      <div v-if="takes.length > 1" class="take-switcher" @pointerdown.stop @dblclick.stop @click.stop>
        <button type="button" :aria-label="t('Previous take')" @click="$emit('step', -1)"><ChevronLeft class="size-3.5" /></button>
        <span aria-live="polite" aria-atomic="true">{{ takeIndex }} / {{ takes.length }}</span>
        <button type="button" :aria-label="t('Next take')" @click="$emit('step', 1)"><ChevronRight class="size-3.5" /></button>
      </div>
    </div>

    <template #ports>
      <span class="node-port output-port" style="top: 28px; left: -8px; right: auto" />
      <button
        v-if="take?.status === 'done' && (!isVideo || take.posterUrl)"
        class="node-port output-port"
        style="top: 28px"
        data-port="out"
        :data-node-id="node.id"
        :aria-label="isVideo ? t('Continue from video still') : t('Continue from image')"
        aria-haspopup="menu"
        :title="t('Click to continue · drag to connect')"
        @click.stop="$event.detail === 0 && $emit('continue')"
        @keydown.stop
      />
    </template>
  </NodeFrame>
  <TakeAudioDialog v-if="studio.live && take && isVideo" :open="audioOpen" :take-id="take.id" @close="audioOpen = false" @updated="studio.refreshGenerations()" />
  <ReferenceReportDialog v-if="generation && take" :open="reportOpen" :generation-id="generation.id" :take-id="take.id" @close="reportOpen = false" />
</template>

<style scoped>
.video-badge { position: absolute; left: 8px; bottom: 8px; display: inline-flex; align-items: center; gap: 4px; border-radius: 5px; padding: 3px 6px; background: #0009; color: white; font-size: 10px; pointer-events: none; }
.group\/take:has(.take-switcher) .video-badge { bottom: 38px; }
.take-switcher { position: absolute; z-index: 2; left: 8px; bottom: 8px; display: flex; align-items: center; gap: 5px; border-radius: 18px; padding: 3px; color: white; background: rgb(0 0 0 / 65%); font-size: 11px; font-variant-numeric: tabular-nums; }
.take-switcher button { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; }
.take-switcher button:hover, .take-switcher button:focus-visible { background: rgb(255 255 255 / 20%); }

.take-action {
  opacity: 0;
  pointer-events: none;
  transition:
    opacity 160ms ease,
    background-color 160ms ease;
}
.group\/take:hover .take-action,
.group\/take:focus-within .take-action,
.take-action.is-favorite,
.take-selected .take-action {
  opacity: 1;
  pointer-events: auto;
}
@media (hover: none) {
  .take-action {
    opacity: 1;
    pointer-events: auto;
  }
}
.take-actions { flex-wrap: wrap; }
.take-action { flex-shrink: 0; }
.take-failure { overflow-y: auto; overscroll-behavior: contain; overflow-wrap: anywhere; }
.take-failure > * { flex-shrink: 0; max-width: 100%; }

</style>
