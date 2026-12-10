<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'

const props = defineProps<{
  src: string
  previewSrc?: string | null
  fallbackSrc?: string | null
  alt: string
}>()
const image = useTemplateRef<HTMLImageElement>('image')
const loaded = shallowRef(false)
const useFallback = shallowRef(false)
const source = computed(() => useFallback.value && props.fallbackSrc ? props.fallbackSrc : props.src)
const showPreview = computed(() => Boolean(props.previewSrc && props.previewSrc !== source.value && !loaded.value))

watch(() => props.src, async (_src, _before, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  loaded.value = false
  useFallback.value = false
  await nextTick()
  // Cached images may already be complete without firing another load.
  if (current && image.value?.complete && image.value.naturalWidth > 0) loaded.value = true
}, { immediate: true })

function onLoad(event: Event) {
  if (event.currentTarget === image.value) loaded.value = true
}
function onError(event: Event) {
  if (event.currentTarget !== image.value) return
  // Keep the preview visible during a failed derivative fetch; try the original once.
  if (!useFallback.value && props.fallbackSrc && props.fallbackSrc !== source.value) useFallback.value = true
}
</script>

<template>
  <div class="progressive-image">
    <img v-if="showPreview" :src="previewSrc!" alt="" aria-hidden="true"
      class="progressive-image__picture" decoding="async" :draggable="false" data-preview />
    <img :key="source" ref="image" :src="source" :alt="alt" decoding="async" :draggable="false"
      class="progressive-image__picture progressive-image__full" :class="{ 'progressive-image__pending': showPreview }"
      @load="onLoad" @error="onError" />
  </div>
</template>

<style scoped>
.progressive-image { display: grid; place-items: center; min-width: 0; width: 100%; }
.progressive-image__picture { grid-area: 1 / 1; width: 100%; max-width: 100%; max-height: inherit; object-fit: contain; }
.progressive-image__full { z-index: 1; }
.progressive-image__pending { opacity: 0; }
</style>
