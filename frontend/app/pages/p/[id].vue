<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { Upload, ChevronRight, Layers, Zap, RotateCcw } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import ProjectSaveStatus from '~/features/workspace/ProjectSaveStatus.vue'
import CanvasBoard from '~/features/canvas/CanvasBoard.vue'
import TakeViewer from '~/features/feed/TakeViewer.vue'
import HoverVideo from '~/shared/media/HoverVideo.vue'
import ImageCropDialog from '~/features/canvas/ImageCropDialog.vue'
import type { ImageCropSource } from '~/entities/studio/imageCrop'
import VModal from '~/shared/ui/VModal.vue'
import type { Generation, Take, LibraryItem } from '~/entities/studio/types'
import { REFERENCE_W, nodeSize } from '~/entities/studio/geometry'
import { useStudioStore } from '~/stores/studio'
import { capabilitiesForModel } from '~/entities/studio/generation'
import { formatTokens } from '~/entities/billing/types'

const board = useTemplateRef<InstanceType<typeof CanvasBoard>>('board')
const studio = useStudioStore()
const route = useRoute()

onMounted(() => {
  studio.seed()
  if (!studio.project(projectId.value)) navigateTo('/studio', { replace: true })
})

const projectId = computed(() => String(route.params.id))
const project = computed(() => studio.project(projectId.value))
const pickerTarget = ref<string | null>(null)
const pickerSlot = ref<'start' | 'end'>()
const pickerMediaType = shallowRef<'all' | 'image' | 'video'>('all')
const pickerSupportsVideo = computed(() => {
  if (pickerSlot.value) return false
  const node = project.value?.nodes.find(item => item.id === pickerTarget.value)
  return !node || node.type === 'generator' && node.draft.mode === 'video' && Boolean(capabilitiesForModel(studio.generationCapabilities, node.draft).maxReferenceVideos)
})
const referenceImages = computed(() => studio.library.filter(item =>
  (item.mediaType !== 'video' || pickerSupportsVideo.value) && (pickerMediaType.value === 'all' || (item.mediaType ?? 'image') === pickerMediaType.value)))
watch(pickerSupportsVideo, supports => { if (!supports && pickerMediaType.value === 'video') pickerMediaType.value = 'all' })

/* ------------------------------ title rename ----------------------------- */

const editingTitle = ref(false)
const titleDraft = ref('')
const titleInput = useTemplateRef<HTMLInputElement>('titleInput')
const titleControl = useTemplateRef<HTMLButtonElement>('titleControl')

function startRename() {
  if (!project.value) return
  titleDraft.value = project.value.title
  editingTitle.value = true
  nextTick(() => titleInput.value?.select())
}

function commitRename(restoreFocus = false) {
  if (!editingTitle.value) return
  if (project.value) studio.renameProject(project.value.id, titleDraft.value)
  editingTitle.value = false
  if (restoreFocus) nextTick(() => titleControl.value?.focus({ preventScroll: true }))
}
function cancelRename() {
  editingTitle.value = false
  nextTick(() => titleControl.value?.focus({ preventScroll: true }))
}

/* ---------------------------- reference picker ---------------------------- */

const pickerOpen = ref(false)
const pickerRequiresIdentityAuthorization = computed(() => {
  const node = project.value?.nodes.find((item) => item.id === pickerTarget.value)
  return node?.type === 'generator' && node.draft.mode === 'video' && !capabilitiesForModel(studio.generationCapabilities, node.draft).characterVideo
})

const pickerPoint = ref<{ x: number; y: number }>()
function openPicker(
  generatorId: string | null,
  point?: { x: number; y: number },
  slot?: 'start' | 'end',
) {
  pickerPoint.value = point
  pickerSlot.value = slot
  pickerTarget.value = generatorId
  pickerOpen.value = true
}

function placeReference(item: { id?: string; url: string; name: string; mediaType?: 'image' | 'video'; durationS?: number; posterUrl?: string | null }) {
  if (!project.value) return
  const target = pickerTarget.value
    ? project.value.nodes.find((n) => n.id === pickerTarget.value)
    : null
  const connectedCount = target
    ? project.value.edges.filter((e) => e.to === target.id).length
    : 0
  const x = target ? target.x - REFERENCE_W - 96 : (pickerPoint.value?.x ?? 80)
  const y = target
    ? target.y + connectedCount * (REFERENCE_W + 48)
    : (pickerPoint.value?.y ?? 80)
  const position = studio.freePosition(project.value.id, x, y, REFERENCE_W, REFERENCE_W + 40)
  const node = studio.placeReference(project.value.id, item, position.x, position.y, target?.id, pickerSlot.value)
  if (target && !project.value.edges.some((edge) => edge.from === node.id && edge.to === target.id && edge.slot === pickerSlot.value))
    toast.error(t(studio.connectionError(project.value.id, node.id, target.id, pickerSlot.value) ?? 'Could not connect this reference.'))
  pickerOpen.value = false
  nextTick(() => board.value?.focusNodes(target ? [node.id, target.id] : [node.id]))
}

const fileInput = ref<HTMLInputElement | null>(null)

const uploading = shallowRef(false)
async function onUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || uploading.value) return
  uploading.value = true
  try {
    const item = await studio.uploadLibraryItem(file)
    placeReference(item)
    toast(t('Added to your library'))
  } catch (cause) {
    toast.error(t(cause instanceof Error ? cause.message : 'Upload failed.'))
  } finally {
    uploading.value = false
  }
}

/* -------------------------------- viewer --------------------------------- */

const viewerTake = ref<Take | null>(null)
const viewerGeneration = ref<Generation | null>(null)

function openTake(takeId: string) {
  const found = studio.findTake(takeId)
  if (!found) return
  viewerTake.value = found.take
  viewerGeneration.value = found.generation
}

const imageEditorSource = shallowRef<ImageCropSource | null>(null)
function editImage(nodeId: string) {
  const node = project.value?.nodes.find((node) => node.id === nodeId)
  if (node?.type !== 'take') return
  const found = studio.findTake(node.takeId)
  if (!found || found.generation.draft.mode !== 'image' || found.take.status !== 'done' || !found.take.url) return
  imageEditorSource.value = { projectId: projectId.value, nodeId, assetId: found.take.assetId,
    url: found.take.url, name: node.title || `Image ${found.generation.takes.findIndex((take) => take.id === node.takeId) + 1}` }
}
function placeEditedImage(asset: LibraryItem, source: ImageCropSource) {
  const target = studio.project(source.projectId)
  if (!target) return
  const original = target.nodes.find((node) => node.id === source.nodeId)
  const found = original?.type === 'take' ? studio.findTake(original.takeId) : null
  const position = studio.freePosition(target.id, original ? original.x + nodeSize(original, found?.generation.draft.aspect).w + 48 : 80,
    original?.y ?? 80, REFERENCE_W, REFERENCE_W + 40)
  const node = studio.addReferenceNode(target.id, asset, position.x, position.y)
  if (projectId.value === target.id) nextTick(() => board.value?.focusNodes([node.id]))
  toast(t('Edited copy added to your library and canvas'))
}
</script>

<template>
  <div v-if="project" class="project-workspace">
    <header class="project-header">
      <span class="project-breadcrumb">{{ t('Projects') }}</span
      ><ChevronRight class="size-3.5 text-ink-3" />
      <input
        v-if="editingTitle"
        ref="titleInput"
        v-model="titleDraft"
        :aria-label="t('Project name')"
        maxlength="160"
        class="h-8 rounded-(--radius-xs) bg-surface-2 px-2 text-[15px] font-semibold tracking-tight outline-none"
        @blur="commitRename()"
        @keydown.enter.prevent="commitRename(true)"
        @keydown.escape.prevent="cancelRename"
      />
      <button v-else ref="titleControl" type="button" class="project-title" :title="t('Rename')" @click="startRename">
        {{ project.title }}
      </button>
      <span class="header-divider" />
      <span class="canvas-label"><Layers class="size-3.5" /> {{ t('Canvas') }}</span>
      <div class="project-header-actions">
        <ProjectSaveStatus v-if="studio.live" :id="project.id" />
        <template v-else>
          <span class="credit-balance"><Zap class="size-3.5" />{{ formatTokens(studio.tokens, locale) }}<span>{{ t('demo tokens') }}</span></span>
          <button type="button" class="rounded-md p-2 text-ink-2 hover:bg-surface-2 hover:text-ink-1 focus-visible:outline-2 focus-visible:outline-accent" :title="t('Reset demo tokens')" :aria-label="t('Reset demo tokens')" @click="studio.resetDemoTokens(); toast.success(t('Demo tokens reset'))">
            <RotateCcw class="size-3.5" />
          </button>
        </template>
      </div>
    </header>
    <div class="canvas-workspace">
      <div class="canvas-stage">
        <CanvasBoard
          :key="`${project.id}:${studio.reloads[project.id] ?? 0}`"
          ref="board"
          :project-id="project.id"
          @pick-reference="openPicker"
          @open-take="openTake"
          @edit-image="editImage"
        />
      </div>
    </div>

    <!-- reference picker -->
    <VModal v-model:open="pickerOpen" :title="t('Add a reference')">
      <p v-if="studio.live && pickerRequiresIdentityAuthorization" class="mb-4 text-xs leading-relaxed text-ink-2">
        {{ t('Photos of real people require BytePlus-verified assets for video. An ordinary upload does not provide that authorization; non-portrait references can still be used.') }}
      </p>
      <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div class="flex rounded-full border border-line p-1" :aria-label="locale === 'uk' ? 'Тип медіа' : 'Media type'">
          <button v-for="filter in (['all', 'image', 'video'] as const)" :key="filter" type="button"
            class="rounded-full px-3 py-1 text-xs disabled:opacity-40" :class="pickerMediaType === filter ? 'bg-surface-3 text-ink' : 'text-ink-2'"
            :aria-pressed="pickerMediaType === filter" :disabled="filter === 'video' && !pickerSupportsVideo"
            @click="pickerMediaType = filter">{{ filter === 'all' ? t('All') : filter === 'image' ? t('Images') : t('Videos') }}</button>
        </div>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3.5 text-[13px] font-medium text-ink-2 transition-colors hover:text-ink"
          :disabled="uploading"
          @click="fileInput?.click()"
        >
          <Upload class="size-3.5" />
          {{ uploading ? t('Uploading…') : t('Upload new') }}
        </button>
        <input ref="fileInput" type="file" :accept="pickerSupportsVideo ? 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm' : 'image/jpeg,image/png,image/webp'" class="hidden" @change="onUpload" />
      </div>
      <div v-if="referenceImages.length === 0" class="py-6 text-center text-[14px] text-ink-2">
        {{ locale === 'uk' ? 'Немає відповідних файлів. Завантажте референс або змініть фільтр.' : 'No matching files. Upload a reference or change the filter.' }}
      </div>
      <div v-else class="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto">
        <button
          v-for="item in referenceImages"
          :key="item.id"
          type="button"
          class="group relative aspect-square overflow-hidden rounded-(--radius-sm) border border-line transition-colors hover:border-accent"
          @click="placeReference(item)"
        >
          <HoverVideo v-if="item.mediaType === 'video'" :src="item.url" :poster="item.posterUrl" :label="item.name" />
          <img v-else :src="item.thumbnailUrl ?? item.url" :alt="item.name" loading="lazy" class="size-full object-cover" />
          <span
            class="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-2 pb-1.5 pt-4 text-left text-[11px] font-medium text-white"
          >
            {{ item.name }}
          </span>
        </button>
      </div>
    </VModal>

    <ImageCropDialog :source="imageEditorSource" @close="imageEditorSource = null" @saved="placeEditedImage" />
    <TakeViewer
      :take="viewerTake"
      :generation="viewerGeneration"
      @close="
        () => {
          viewerTake = null
          viewerGeneration = null
        }
      "
    />
  </div>
</template>
