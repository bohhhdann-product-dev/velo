<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { Play, Image as ImageIcon, Check } from 'lucide-vue-next'
import type { Character, CharacterOutput } from '~/entities/character/types'
import { useWorkspaceStore } from '~/stores/workspace'
import { useStudioStore } from '~/stores/studio'
import { useCharactersStore } from '~/stores/characters'
import { IMAGE_MODELS } from '~/entities/studio/catalog'
import VModal from '~/shared/ui/VModal.vue'
import VButton from '~/shared/ui/VButton.vue'
import VProgressiveImage from '~/shared/ui/VProgressiveImage.vue'

const props = defineProps<{ character: Character }>()
const workspace = useWorkspaceStore()
const studio = useStudioStore()
const characters = useCharactersStore()
let active = true
const selected = shallowRef<CharacterOutput | null>(null)
const applying = shallowRef(false)
const applyError = shallowRef('')
const reviewOpen = computed({ get: () => !!selected.value, set: (open) => { if (!open && !applying.value) selected.value = null } })
const canApply = computed(() => !!characters.find(props.character.id)?.savedAt)
async function applySheet() {
  if (!selected.value || applying.value) return
  applying.value = true
  applyError.value = ''
  try {
    await characters.applySheet(props.character.id, selected.value.id)
    if (!active) return
    selected.value = null
    await load()
  } catch (cause) { applyError.value = cause instanceof Error ? cause.message : 'Could not update the reference sheet.' }
  finally { applying.value = false }
}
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
watch(() => [props.character.id, props.character.characterVersionId, workspace.live, workspace.sessionVersion], load, { immediate: true })
onBeforeUnmount(() => { active = false; request++ })
const outputs = computed<CharacterOutput[]>(() => {
  if (workspace.live) return loaded.value
  const assetId = props.character.sheetAssetId ?? `character:${props.character.id}`
  return studio.generations.filter(generation => generation.characterReferences?.includes(assetId))
    .flatMap(generation => {
      const project = studio.project(generation.projectId)
      return project ? generation.takes.filter(take => take.status === 'done').map(take => ({
        id: take.id, generationId: generation.id, projectId: project.id, projectTitle: project.title,
        mode: generation.draft.mode, aspect: generation.draft.aspect, createdAt: generation.createdAt,
        previewUrl: generation.draft.mode === 'video' ? take.posterUrl : take.previewUrl ?? take.url,
        sourceUrl: generation.draft.mode === 'image' ? take.url : null,
        viewUrl: generation.draft.mode === 'image' ? take.viewUrl : null,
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
      <article v-for="(output, index) in outputs" :key="output.id" class="output-card">
      <NuxtLink :to="`/p/${output.projectId}`" :aria-label="t('Take {count}: open {name}', { count: index + 1, name: output.projectTitle })">
        <div class="output-image" :style="{ aspectRatio: output.aspect.replace(':', '/') }">
          <img v-if="output.previewUrl" :src="output.previewUrl" alt="" loading="lazy" />
          <ImageIcon v-else class="size-6" />
          <span v-if="output.mode === 'video'" class="video-badge"><Play class="size-3.5" /> {{ t('Video') }}</span>
        </div>
        <span class="output-title">{{ output.projectTitle }}</span>
        <small v-if="output.modelId" class="output-model">{{ IMAGE_MODELS.find(model => model.value === output.modelId)?.label ?? output.modelId }}</small>
      </NuxtLink>
      <button v-if="workspace.live && canApply && output.canApplyAsSheet" type="button" class="apply-sheet" :disabled="applying" @click="selected = output; applyError = ''"><Check class="size-3.5" />{{ t('Use as reference sheet') }}</button>
      </article>
    </div>
    <VModal v-model:open="reviewOpen" :title="t('Update this character’s reference sheet?')" wide>
      <template v-if="selected">
        <VProgressiveImage v-if="selected.previewUrl" :src="selected.viewUrl ?? selected.sourceUrl ?? selected.previewUrl"
          :preview-src="selected.previewUrl" :fallback-src="selected.sourceUrl"
          :alt="t('New character reference sheet')" class="sheet-review" />
        <p class="review-copy">{{ t('This image becomes the saved character for new prompts. Existing canvas references keep their original version.') }}</p>
        <p v-if="applyError" role="alert" class="character-error">{{ t(applyError) }}</p>
        <div class="review-actions"><VButton :disabled="applying" @click="selected = null">{{ t('Cancel') }}</VButton><VButton variant="primary" :disabled="applying" @click="applySheet">{{ applying ? t('Saving…') : t('Apply reference sheet') }}</VButton></div>
      </template>
    </VModal>
  </section>
</template>

<style scoped>
.output-model { display: block; font-size: 10px; color: var(--ink-3); margin-top: 5px; }
.apply-sheet { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; width: 100%; padding: 6px; margin-top: 10px; border: 1px solid var(--line); border-radius: 8px; font-size: 11px; color: var(--sage-ink); }
.sheet-review { width: 100%; max-height: 55vh; border-radius: 12px; overflow: hidden; background: var(--surface-2); }
.review-copy { font-size: 13px; line-height: 1.7; color: var(--ink-2); margin: 16px 0; }
.review-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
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
