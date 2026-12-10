<script setup lang="ts">
import { Clapperboard } from 'lucide-vue-next'
import VModal from '~/shared/ui/VModal.vue'
import HoverVideo from '~/shared/media/HoverVideo.vue'
import { useLocale } from '~/shared/i18n/useLocale'
import { useStudioStore } from '~/stores/studio'
import { capabilitiesForModel } from '~/entities/studio/generation'
import { videoModel } from '~/entities/studio/catalog'
import type { GeneratorNode, LibraryItem } from '~/entities/studio/types'
const props = defineProps<{ node: GeneratorNode; projectId: string }>()
const studio = useStudioStore()
const { locale } = useLocale()
const label = (en: string, uk: string) => locale.value === 'uk' ? uk : en
const open = shallowRef(false)
const selected = ref<string[]>([])
const media = shallowRef<'all' | 'image' | 'video'>('all')
const error = shallowRef('')
const project = computed(() => studio.project(props.projectId))
const edges = computed(() => project.value?.edges.filter(edge => edge.to === props.node.id) ?? [])
const saved = computed(() => edges.value.filter(edge => edge.scene).flatMap(edge => {
  const node = project.value?.nodes.find(node => node.id === edge.from)
  return node?.type === 'reference' && node.assetId ? [node.assetId] : []
}))
const caps = computed(() => capabilitiesForModel(studio.generationCapabilities, props.node.draft))
const otherEdges = computed(() => edges.value.filter(edge => !edge.scene))
const room = computed(() => Math.max(0, (studio.live ? caps.value.maxVideoReferences : videoModel(props.node.draft).maxReferences) - otherEdges.value.length))
const videoRoom = computed(() => Math.max(0, (caps.value.maxReferenceVideos ?? 0) - otherEdges.value.filter(edge => project.value?.nodes.some(node => node.id === edge.from && node.type === 'reference' && node.assetKind === 'video')).length))
const usedAssets = computed(() => new Set(otherEdges.value.flatMap(edge => {
  const source = project.value?.nodes.find(node => node.id === edge.from)
  return source?.type === 'reference' && source.assetId ? [source.assetId] : []
})))
const choices = computed(() => studio.library.filter(item => !usedAssets.value.has(item.id) && (media.value === 'all' || (item.mediaType ?? 'image') === media.value) && (videoRoom.value > 0 || item.mediaType !== 'video')))
const videoCount = computed(() => studio.library.filter(item => selected.value.includes(item.id) && item.mediaType === 'video').length)
function disabled(item: LibraryItem) { return !selected.value.includes(item.id) && (selected.value.length >= room.value || item.mediaType === 'video' && videoCount.value >= videoRoom.value) }
function choose(item: LibraryItem) {
  const at = selected.value.indexOf(item.id)
  if (at !== -1) selected.value.splice(at, 1)
  else if (room.value === 1 && (item.mediaType !== 'video' || videoRoom.value > 0)) selected.value = [item.id]
  else if (!disabled(item)) selected.value.push(item.id)
}
watch(open, value => { if (value) { selected.value = [...saved.value]; media.value = 'all'; error.value = '' } })
function apply() {
  const items = selected.value.map(id => studio.library.find(item => item.id === id)).filter((item): item is LibraryItem => !!item)
  // Keep missing/deleted selections visible as a clearable state, never invent an asset.
  if (items.length !== selected.value.length) { error.value = label('A selected file is no longer available. Clear it and choose again.', 'Один із файлів більше недоступний. Очистіть вибір і оберіть знову.'); return }
  error.value = studio.setSceneReferences(props.projectId, props.node.id, items) ?? ''
  if (!error.value) open.value = false
}
</script>
<template>
  <button type="button" class="scene-trigger" @pointerdown.stop @click="open = true"><Clapperboard :size="14" />{{ saved.length ? label(`${saved.length} scenes`, `Сцен: ${saved.length}`) : label('Scenes', 'Сцени') }}</button>
  <VModal v-model:open="open" :title="label('Scenes', 'Сцени')">
    <div class="scene-picker" @pointerdown.stop @keydown.stop @wheel.stop>
      <p>{{ label('Choose your scene references in the order they should guide the take.', 'Оберіть власні референси сцен у потрібному порядку.') }}</p>
      <div class="scene-filters"><button v-for="filter in (['all','image','video'] as const)" :key="filter" type="button" :aria-pressed="media === filter" :disabled="filter === 'video' && !videoRoom" @click="media = filter">{{ filter === 'all' ? label('All','Усі') : filter === 'image' ? label('Images','Зображення') : label('Videos','Відео') }}</button></div>
      <p v-if="room === 0 && !saved.length" role="status">{{ label('All reference slots are in use. Remove a reference to add a scene.', 'Усі місця для референсів зайняті. Видаліть референс, щоб додати сцену.') }}</p>
      <div class="scene-grid"><button v-for="item in choices" :key="item.id" type="button" :aria-pressed="selected.includes(item.id)" :disabled="disabled(item) && room !== 1" @click="choose(item)">
        <HoverVideo v-if="item.mediaType === 'video'" :src="item.url" :poster="item.posterUrl" :label="item.name" />
        <img v-else :src="item.thumbnailUrl ?? item.url" alt="" loading="lazy" />
        <b v-if="selected.includes(item.id)">{{ selected.indexOf(item.id) + 1 }}</b><span>{{ item.name }}</span>
      </button></div>
      <p v-if="!choices.length">{{ label('No scene references yet. Upload images or clips to your library first.', 'Поки немає референсів сцен. Спочатку завантажте зображення або відео до бібліотеки.') }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <footer><span>{{ selected.length }} / {{ room }} {{ label('selected','обрано') }}</span><button type="button" @click="selected = []">{{ label('Clear','Очистити') }}</button><button type="button" class="scene-apply" @click="apply">{{ label('Apply','Застосувати') }}</button></footer>
    </div>
  </VModal>
</template>
<style scoped>
.scene-trigger { display:flex; align-items:center; gap:7px; margin:0 18px 14px; font-size:12px; color:var(--ink-2); }
.scene-trigger:hover { color:var(--ink); }
.scene-picker { display:grid; gap:16px; font-size:13px; }
.scene-picker p { color:var(--ink-2); line-height:1.5; }
.scene-filters { display:flex; gap:6px; }
.scene-filters button { padding:6px 12px; border-radius:20px; border:1px solid var(--line); }
.scene-filters button[aria-pressed=true] { background:var(--surface-3); border-color:var(--accent); }
.scene-picker button:disabled { opacity:.4; }
.scene-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; max-height:360px; overflow:auto; }
.scene-grid button { position:relative; overflow:hidden; border:1px solid var(--line); border-radius:12px; }
.scene-grid button[aria-pressed=true] { border-color:var(--accent); box-shadow:0 0 0 1px var(--accent); }
.scene-grid img, .scene-grid :deep(.hover-video) { width:100%; height:110px; object-fit:cover; }
.scene-grid b { position:absolute; top:8px; left:8px; display:grid; place-items:center; width:24px; height:24px; border-radius:50%; background:var(--accent); color:var(--accent-ink, #09200f); }
.scene-grid span { display:block; padding:8px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.scene-picker footer { display:flex; gap:16px; align-items:center; }
.scene-picker footer span { margin-right:auto; color:var(--ink-2); }
.scene-apply { padding:8px 16px; border-radius:12px; background:var(--accent); color:var(--accent-ink, #09200f); }
</style>
