<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import VModal from '~/shared/ui/VModal.vue'
import { centeredImageCrop, cropOutputSize, imageCropMutationKey, validImageCrop, type ImageCrop, type ImageCropSource } from '~/entities/studio/imageCrop'
import type { LibraryItem } from '~/entities/studio/types'
import { useStudioStore } from '~/stores/studio'
import { useWorkspaceStore } from '~/stores/workspace'

const props = defineProps<{ source: ImageCropSource | null }>()
const emit = defineEmits<{ close: []; saved: [asset: LibraryItem, source: ImageCropSource] }>()
const studio = useStudioStore(), workspace = useWorkspaceStore()
const image = useTemplateRef<HTMLImageElement>('image')
const crop = shallowRef<ImageCrop | null>(null)
const dimensions = shallowRef({ width: 0, height: 0 })
const busy = shallowRef(false), dirty = shallowRef(false), discard = shallowRef(false), unconfirmed = shallowRef(false)
const error = shallowRef('')
let version = 0
watch(() => props.source, () => {
  version++
  crop.value = null
  dimensions.value = { width: 0, height: 0 }
  error.value = ''
  busy.value = false
  dirty.value = false
  discard.value = false
  unconfirmed.value = false
})
onBeforeUnmount(() => { version++ })
const open = computed({ get: () => props.source !== null, set: (value) => { if (!value) close() } })
const sourceUrl = computed(() => props.source?.assetId && studio.live
  ? `/api/assets/${encodeURIComponent(props.source.assetId)}/file?variant=source` : props.source?.url)
const locked = computed(() => busy.value || unconfirmed.value)
const selectionStyle = computed(() => crop.value ? {
  left: `${crop.value.x / dimensions.value.width * 100}%`, top: `${crop.value.y / dimensions.value.height * 100}%`,
  width: `${crop.value.width / dimensions.value.width * 100}%`, height: `${crop.value.height / dimensions.value.height * 100}%`,
} : {})

function loaded() {
  const el = image.value
  if (!el?.naturalWidth || !el.naturalHeight) return
  dimensions.value = { width: el.naturalWidth, height: el.naturalHeight }
  crop.value = centeredImageCrop(el.naturalWidth, el.naturalHeight)
}
function preset(ratio?: number) {
  if (locked.value || !crop.value) return
  crop.value = centeredImageCrop(dimensions.value.width, dimensions.value.height, ratio)
  dirty.value = true
}
function change(field: keyof ImageCrop, event: Event) {
  if (locked.value || !crop.value) return
  const value = Math.round(Number((event.target as HTMLInputElement).value))
  if (!Number.isFinite(value)) return
  const next = { ...crop.value }
  if (field === 'outputWidth') Object.assign(next, cropOutputSize(next.width, next.height, Math.max(1, value)))
  else {
    if (field === 'x') next.x = Math.max(0, Math.min(value, dimensions.value.width - next.width))
    if (field === 'y') next.y = Math.max(0, Math.min(value, dimensions.value.height - next.height))
    if (field === 'width') next.width = Math.max(1, Math.min(value, dimensions.value.width - next.x))
    if (field === 'height') next.height = Math.max(1, Math.min(value, dimensions.value.height - next.y))
    Object.assign(next, cropOutputSize(next.width, next.height))
  }
  crop.value = next
  dirty.value = true
}
let drag: { x: number; y: number; crop: ImageCrop; width: number; height: number } | null = null
function startDrag(event: PointerEvent) {
  if (locked.value || !crop.value || event.button !== 0) return
  const bounds = image.value?.getBoundingClientRect()
  if (!bounds?.width || !bounds.height) return
  drag = { x: event.clientX, y: event.clientY, crop: { ...crop.value }, width: bounds.width, height: bounds.height }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  event.preventDefault()
}
function move(event: PointerEvent) {
  if (!drag || locked.value) return
  crop.value = { ...drag.crop,
    x: Math.round(Math.max(0, Math.min(dimensions.value.width - drag.crop.width,
      drag.crop.x + (event.clientX - drag.x) / drag.width * dimensions.value.width))),
    y: Math.round(Math.max(0, Math.min(dimensions.value.height - drag.crop.height,
      drag.crop.y + (event.clientY - drag.y) / drag.height * dimensions.value.height))),
  }
  dirty.value = true
}
function close() {
  if (busy.value || dirty.value || unconfirmed.value) discard.value = true
  else leave()
}
function leave() {
  // Invalidate a pending completion before the parent's next render removes us.
  version++
  emit('close')
}
async function save() {
  const source = props.source, request = crop.value
  if (busy.value || !source || !request || !validImageCrop(request, dimensions.value.width, dimensions.value.height)) return
  const currentVersion = version
  busy.value = true
  error.value = ''
  try {
    let asset: LibraryItem
    if (studio.live) {
      if (!source.assetId) throw new Error('This image has no stored source to edit.')
      asset = await studio.cropLibraryItem(source.assetId, request)
    } else {
      const canvas = document.createElement('canvas')
      canvas.width = request.outputWidth; canvas.height = request.outputHeight
      const context = canvas.getContext('2d')
      if (!context || !image.value) throw new Error('Image editing is unavailable in this browser.')
      context.drawImage(image.value, request.x, request.y, request.width, request.height, 0, 0, canvas.width, canvas.height)
      asset = studio.addLibraryItem(canvas.toDataURL('image/webp', 0.9), `${source.name} (edited)`)
    }
    if (version !== currentVersion) return
    dirty.value = false
    unconfirmed.value = false
    emit('saved', asset, source)
    emit('close')
  } catch (cause) {
    if (version !== currentVersion) return
    unconfirmed.value = Boolean(source.assetId && workspace.hasPendingMutation(imageCropMutationKey(source.assetId, request)))
    error.value = cause instanceof Error ? cause.message : 'Could not save the edited image.'
  } finally { if (version === currentVersion) busy.value = false }
}
</script>

<template>
  <VModal v-model:open="open" :title="t('Edit image copy')" wide>
    <p class="crop-help">{{ t('Crop or resize this image. Save adds a new image to your library and canvas; the original stays available.') }}</p>
    <div class="crop-preview">
      <div class="crop-image-wrap">
        <img ref="image" :src="sourceUrl" :alt="t('Image to crop')" draggable="false" @load="loaded" @error="error = 'Could not load the source image. Close and try again.'" />
        <div v-if="crop" class="crop-selection" :style="selectionStyle" :aria-label="t('Crop selection; drag to move')" @pointerdown="startDrag" @pointermove="move" @pointerup="drag = null" @pointercancel="drag = null" />
      </div>
    </div>
    <template v-if="crop">
      <fieldset class="crop-presets" :disabled="locked">
        <legend class="sr-only">{{ t('Crop shape') }}</legend>
        <button type="button" @click="preset()">{{ t('Original') }}</button><button type="button" @click="preset(1)">{{ t('Square') }}</button><button type="button" @click="preset(16 / 9)">16:9</button><button type="button" @click="preset(9 / 16)">9:16</button>
      </fieldset>
      <fieldset class="crop-fields" :disabled="locked">
        <legend class="sr-only">{{ t('Crop position and size in pixels') }}</legend>
        <label v-for="field in ['x', 'y', 'width', 'height'] as const" :key="field">{{ { x: t('Left'), y: t('Top'), width: t('Width'), height: t('Height') }[field] }}<input type="number" :min="field === 'x' || field === 'y' ? 0 : 1" :value="crop[field]" @change="change(field, $event)" /></label>
        <label>{{ t('Output width') }}<input type="number" min="1" max="4096" :value="crop.outputWidth" @change="change('outputWidth', $event)" /></label>
      </fieldset>
      <p class="crop-help">{{ t('Output:') }} {{ crop.outputWidth }} × {{ crop.outputHeight }} {{ t('pixels. Connect the saved copy to use it as a generation reference.') }}</p>
    </template>
    <p v-if="error" class="crop-error" role="alert">{{ t(error) }}</p>
    <p v-if="unconfirmed" class="crop-help">{{ t('Save is unconfirmed. Retry the same edit to check its result.') }}</p>
    <div v-if="discard" class="crop-discard" role="alert">
      <p>{{ busy ? t('Save is still pending. You can close the editor and check your library for the copy.') : unconfirmed ? t('A copy may already be saved. Retry Save to confirm it, or close and check your library.') : t('Discard these unsaved changes?') }}</p>
      <button type="button" @click="discard = false">{{ t('Keep editing') }}</button><button type="button" @click="leave">{{ busy || unconfirmed ? t('Close editor') : t('Discard changes') }}</button>
    </div>
    <div class="crop-footer"><button type="button" @click="close">{{ t('Cancel') }}</button><button type="button" class="crop-save" :disabled="busy || !crop" @click="save">{{ busy ? t('Saving…') : unconfirmed ? t('Retry save') : t('Save edited copy') }}</button></div>
  </VModal>
</template>

<style scoped>
.crop-help { color: var(--ink-2); font-size: 12px; line-height: 1.6; margin: 0 0 14px; }
.crop-preview { display: flex; justify-content: center; background: #0d1010; border-radius: 10px; overflow: hidden; }
.crop-image-wrap { position: relative; display: inline-flex; max-width: 100%; }
.crop-image-wrap img { display: block; max-width: 100%; max-height: 42vh; object-fit: contain; user-select: none; }
.crop-selection { position: absolute; border: 2px solid var(--accent); box-shadow: 0 0 0 2000px #0008; cursor: move; touch-action: none; }
.crop-presets { display: flex; gap: 8px; margin: 14px 0; }
.crop-presets button, .crop-discard button { padding: 6px 12px; border: 1px solid var(--line); border-radius: 8px; font-size: 12px; }
.crop-fields { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
.crop-fields label { display: grid; gap: 5px; font-size: 11px; color: var(--ink-2); }
.crop-fields input { width: 100%; background: var(--surface-2); border: 1px solid var(--line); border-radius: 7px; padding: 7px; color: var(--ink); }
.crop-footer { display: flex; justify-content: flex-end; gap: 12px; margin-top: 18px; }
.crop-footer button { padding: 9px 14px; border-radius: 9px; font-size: 13px; }
.crop-save { background: var(--accent); color: var(--ink-inverse); font-weight: 600; }
.crop-error { color: var(--danger); font-size: 12px; margin: 10px 0; }
.crop-discard { border: 1px solid var(--line); border-radius: 10px; padding: 12px; font-size: 12px; }
.crop-discard p { margin-bottom: 10px; }
button:disabled, fieldset:disabled { opacity: 0.5; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (max-width: 560px) { .crop-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.crop-presets, .crop-footer { flex-wrap: wrap; }
.crop-fields label, .crop-fields input { min-width: 0; }
.crop-fields label { align-content: start; }
.crop-footer button { max-width: 100%; overflow-wrap: anywhere; }
.crop-discard { display: flex; flex-wrap: wrap; gap: 8px; }
.crop-discard p { flex-basis: 100%; margin-bottom: 2px; }
.crop-error { overflow-wrap: anywhere; }

</style>
