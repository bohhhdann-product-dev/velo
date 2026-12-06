<script setup lang="ts">
import { useHoverPlayback } from './useHoverPlayback'
const props = defineProps<{ src: string; poster?: string | null; label?: string; controls?: boolean }>()
const video = useTemplateRef<HTMLVideoElement>('video')
const loaded = shallowRef(false)
const playing = shallowRef(false)
let intent = 0
function stop() {
  intent++
  playing.value = false
  if (video.value) { video.value.pause(); video.value.currentTime = 0 }
}
const playback = useHoverPlayback(stop)
async function enter(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  playback.claim()
  const request = ++intent
  loaded.value = true
  await nextTick()
  if (request !== intent || !video.value) return
  try {
    video.value.muted = true
    await video.value.play()
    if (request !== intent) { video.value?.pause(); return }
    playing.value = true
  } catch { playing.value = false }
}
function leave(event: PointerEvent) { if (event.pointerType !== 'touch') stop() }
watch(() => props.src, () => { stop(); loaded.value = false })
onBeforeUnmount(stop)
</script>
<template>
  <span class="hover-video" @pointerenter="enter" @pointerleave="leave">
    <img v-if="poster" :src="poster" :alt="label ?? ''" loading="lazy" draggable="false" />
    <span v-else class="video-placeholder" aria-hidden="true">▶</span>
    <video v-if="loaded || controls" ref="video" :src="src" :poster="poster ?? undefined"
      :aria-label="label" :controls="controls" muted loop playsinline preload="none"
      :class="{ visible: playing || controls }" @pointerdown="controls && $event.stopPropagation()" />
  </span>
</template>
<style scoped>
.hover-video { display: block; position: relative; width: 100%; height: 100%; overflow: hidden; }
.hover-video img, .hover-video video { width: 100%; height: 100%; object-fit: cover; }
.hover-video video { position: absolute; inset: 0; opacity: 0; }
.hover-video video.visible { opacity: 1; }
.video-placeholder { display: grid; height: 100%; place-items: center; background: var(--surface-2); color: var(--ink-3); font-size: 18px; }
</style>
