<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { Play, Image as ImageIcon } from 'lucide-vue-next'
import type { Character, CharacterOutput } from '~/entities/character/types'
import { useWorkspaceStore } from '~/stores/workspace'
import { useStudioStore } from '~/stores/studio'

const props = defineProps<{ character: Character }>()
const workspace = useWorkspaceStore()
const studio = useStudioStore()
const loaded = shallowRef<CharacterOutput[]>([])
const loading = shallowRef(false)
const error = shallowRef('')
let request = 0
async function load() {
  const current = ++request
  loaded.value = []
  error.value = ''
  loading.value = workspace.live
  if (!workspace.live) return
  const session = workspace.sessionVersion
  try {
    const result = await workspace.request<{ outputs: CharacterOutput[] }>(`/api/characters/${encodeURIComponent(props.character.id)}/outputs`)
    if (current === request && session === workspace.sessionVersion) loaded.value = result.outputs
  } catch {
    if (current === request && session === workspace.sessionVersion) error.value = 'Could not load these takes.'
  } finally {
    if (current === request) loading.value = false
  }
}
watch(() => [props.character.id, workspace.live, workspace.sessionVersion], load, { immediate: true })
onBeforeUnmount(() => { request++ })
const outputs = computed<CharacterOutput[]>(() => {
  if (workspace.live) return loaded.value
  const assetId = props.character.sheetAssetId ?? `character:${props.character.id}`
  return studio.generations.filter(generation => generation.characterReferences?.includes(assetId))
    .flatMap(generation => {
      const project = studio.project(generation.projectId)
      return project ? generation.takes.filter(take => take.status === 'done').map(take => ({
        id: take.id, generationId: generation.id, projectId: project.id, projectTitle: project.title,
        mode: generation.draft.mode, aspect: generation.draft.aspect, createdAt: generation.createdAt,
        previewUrl: generation.draft.mode === 'video' ? take.posterUrl : take.url,
      })) : []
    }).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60)
})
</script>

<template>
  <section class="character-outputs" aria-labelledby="character-outputs-title">
    <h2 id="character-outputs-title">{{ t('Takes with') }} {{ character.name }}</h2>
    <p class="outputs-description">{{ t('Your latest finished takes across projects.') }}</p>
    <p v-if="loading" role="status">{{ t('Loading takes…') }}</p>
    <p v-else-if="error" role="alert">{{ t(error) }} <button type="button" class="retry" @click="load">{{ t('Try again') }}</button></p>
    <p v-else-if="!outputs.length" class="outputs-empty">{{ t('Use this character in a canvas generation. Finished takes will appear here.') }}</p>
    <div v-else class="outputs-grid">
      <NuxtLink v-for="(output, index) in outputs" :key="output.id" :to="`/p/${output.projectId}`"
        class="output-card" :aria-label="t('Take {count}: open {name}', { count: index + 1, name: output.projectTitle })">
        <div class="output-image" :style="{ aspectRatio: output.aspect.replace(':', '/') }">
          <img v-if="output.previewUrl" :src="output.previewUrl" alt="" loading="lazy" />
          <ImageIcon v-else class="size-6" />
          <span v-if="output.mode === 'video'" class="video-badge"><Play class="size-3.5" /> {{ t('Video') }}</span>
        </div>
        <span class="output-title">{{ output.projectTitle }}</span>
      </NuxtLink>
    </div>
  </section>
</template>

<style scoped>
.character-outputs { margin-top: 48px; padding-top: 28px; border-top: 1px solid var(--line); }
.character-outputs h2 { font-size: 18px; font-weight: 550; }
.outputs-description, .outputs-empty, .character-outputs > p { color: var(--ink-3); font-size: 12px; line-height: 1.7; margin-top: 8px; }
.outputs-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 16px; margin-top: 20px; align-items: start; }
.output-card { display: block; min-width: 0; border-radius: 12px; }
.output-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
.output-image { position: relative; display: grid; place-items: center; overflow: hidden; border-radius: 12px; background: var(--surface-2); }
.output-image img { width: 100%; height: 100%; object-fit: cover; }
.output-title { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; margin-top: 8px; color: var(--ink-2); }
.video-badge { position: absolute; bottom: 8px; left: 8px; display: flex; align-items: center; gap: 4px; background: rgb(0 0 0 / 65%); color: white; padding: 4px 7px; border-radius: 12px; font-size: 10px; }
.retry { text-decoration: underline; margin-left: 8px; }
@media (max-width: 480px) { .outputs-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.character-outputs h2 { overflow-wrap: anywhere; }

</style>
