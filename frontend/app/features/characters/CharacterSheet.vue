<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { ArrowRight, Check, Download, Layers, LoaderCircle, RefreshCw } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import VButton from '~/shared/ui/VButton.vue'
import VModal from '~/shared/ui/VModal.vue'
import { characterPhotos, publishedCharacter, type Character } from '~/entities/character/types'
import { composeCharacterSheet } from '~/entities/character/sheet'
import { useCharactersStore } from '~/stores/characters'
import { useStudioStore } from '~/stores/studio'
import { IMAGE_MODELS } from '~/entities/studio/catalog'
import { characterVideoBlocked } from '~/entities/studio/generation'
const props = defineProps<{ character: Character; returning?: boolean; useBlockedReason?: string; placing?: boolean }>()
const emit = defineEmits<{
  saved: []
  useVideo: []
  useImage: []
  edit: [step: 'face' | 'body']
}>()
const characters = useCharactersStore()
const studio = useStudioStore()
const videoBlocked = computed(() => studio.live ? characterVideoBlocked(studio.generationCapabilities) : '')
const busy = shallowRef(false)
const error = shallowRef('')
const previewOpen = shallowRef(false)
const facePhotos = computed(() => characterPhotos(props.character, 'face'))
const bodyPhotos = computed(() => characterPhotos(props.character, 'body'))
const editingPublished = computed(() => !props.character.savedAt && !!publishedCharacter(props.character))
const downloadUrl = computed(() =>
  props.character.sheetAssetId
    ? `/api/assets/${encodeURIComponent(props.character.sheetAssetId)}/file?variant=source`
    : props.character.sheetUrl,
)
let active = true
onBeforeUnmount(() => {
  active = false
})
async function build() {
  if (busy.value) return
  error.value = ''
  busy.value = true
  const revision = props.character.revision
  const snapshot = JSON.parse(JSON.stringify(props.character)) as Character
  try {
    if (characters.live) await characters.buildSheet(props.character.id)
    else {
      const url = await composeCharacterSheet(snapshot)
      if (active && !characters.setSheet(props.character.id, url, revision))
        error.value = 'Your photos changed. Review them and build the sheet again.'
    }
  } catch (cause) {
    if (active)
      error.value =
        cause instanceof Error ? cause.message : 'Could not build the sheet. Try again.'
  } finally {
    if (active) busy.value = false
  }
}
async function save() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    error.value = await characters.saveAsync(props.character.id)
    if (error.value || !active) return
    toast(t('Character saved'))
    if (!props.useBlockedReason) emit('saved')
  } catch (cause) {
    if (active)
      error.value = cause instanceof Error ? cause.message : 'Could not save character.'
  } finally {
    if (active) busy.value = false
  }
}
</script>
<template>
  <div class="sheet-stage">
    <div class="sheet-heading">
      <h2>{{ t('One character. All your references.') }}</h2>
      <p>
        {{ t('Review the face and body together, then save your character to use with') }}
        <span>@{{ character.handle }}</span
        >.
      </p>
    </div>
    <div class="sheet-layout">
      <section class="sheet-canvas">
        <button
          v-if="character.sheetUrl"
          class="sheet-image"
          :aria-label="t('Open character sheet')"
          @click="previewOpen = true"
        >
          <img :src="character.sheetUrl" :alt="t('{name} reference sheet', { name: character.name })" />
        </button>
        <div v-else class="sheet-draft">
          <div
            v-for="group in [
              { label: 'Face', photos: facePhotos },
              { label: 'Body', photos: bodyPhotos },
            ]"
            :key="group.label"
            class="sheet-row"
          >
            <span>{{ t(group.label) }}</span>
            <div>
              <img
                v-for="photo in group.photos"
                :key="photo.id"
                :src="photo.url"
                :alt="t(photo.label)"
              />
            </div>
          </div>
          <span class="sheet-draft-label"
            ><Layers class="size-3.5" /> {{ t('Reference sheet preview') }}</span
          >
        </div>
        <div class="sheet-caption">
          <span>{{ character.sheetModel ? IMAGE_MODELS.find(model => model.value === character.sheetModel)?.label ?? character.sheetModel : t('Assembled from your photos') }}</span
          ><a
            v-if="character.sheetUrl"
            :href="downloadUrl ?? undefined"
            :download="`${character.handle}-reference-sheet.${characters.live ? 'webp' : 'jpg'}`"
            ><Download class="size-3.5" /> {{ t('Download') }}</a
          >
        </div>
      </section>
      <aside class="sheet-details">
        <div class="sheet-identity">
          <img
            v-if="character.face.photos.front"
            :src="character.face.photos.front.url"
            alt=""
          />
          <div>
            <strong>{{ character.name }}</strong
            ><span>@{{ character.handle }}</span>
          </div>
        </div>
        <div class="sheet-source">
          <div>
            <Check class="size-3.5" /><span
              >{{ t('Face approved') }}
              <small
                >{{ facePhotos.length }}
                {{ facePhotos.length === 1 ? t('photo') : t('photos') }}</small
              ></span
            ><button @click="emit('edit', 'face')">{{ t('Edit') }}</button>
          </div>
          <div>
            <Check class="size-3.5" /><span
              >{{ t('Body approved') }}
              <small
                >{{ bodyPhotos.length }}
                {{ bodyPhotos.length === 1 ? t('photo') : t('photos') }}</small
              ></span
            ><button @click="emit('edit', 'body')">{{ t('Edit') }}</button>
          </div>
        </div>
        <p class="sheet-explanation">
          {{ character.sheetModel ? t('This sheet was edited with AI and explicitly saved by you. Your original photos are kept.') : t('Your uploaded angles stay together in one reference sheet. Photos are kept as supplied; no new views are generated.') }}
        </p>
        <VButton v-if="!character.sheetUrl" variant="primary" :disabled="busy" @click="build"
          ><LoaderCircle v-if="busy" class="size-4 animate-spin" /><Layers
            v-else
            class="size-4"
          />{{ busy ? t('Building sheet…') : t('Build reference sheet') }}</VButton
        >
        <template v-else-if="!character.savedAt"
          ><VButton variant="primary" :disabled="busy" @click="save"
            >{{ editingPublished ? t('Save changes') : returning && !useBlockedReason ? t('Save & use character') : t('Save character')
            }}<ArrowRight class="size-4" /></VButton
          ><button class="rebuild-sheet" :disabled="busy" @click="build">
            <RefreshCw class="size-3.5" :class="{ 'animate-spin': busy }" />{{
              busy ? t('Rebuilding…') : t('Rebuild sheet')
            }}
          </button></template
        >
        <template v-else
          ><div class="saved-character"><Check class="size-4" /> {{ t('Saved to Characters') }}</div>
          <VButton variant="primary" :disabled="!!useBlockedReason || placing" :aria-busy="placing || undefined" @click="returning ? emit('saved') : videoBlocked ? emit('useImage') : emit('useVideo')"
            >{{ placing ? t('Opening your canvas…') : returning ? t('Use in prompt') : videoBlocked ? t('Use in image') : t('Use in a video')
            }}<ArrowRight class="size-4" /></VButton
        ></template>
        <p v-if="videoBlocked" class="sheet-explanation">{{ t(videoBlocked) }}</p>
        <p v-if="error" role="alert" class="character-error">{{ t(error) }}</p>
      </aside>
    </div>
    <VModal v-model:open="previewOpen" :title="t('{name} · reference sheet', { name: character.name })" wide
      ><img
        v-if="character.sheetUrl"
        :src="character.sheetUrl"
        :alt="t('{name} reference sheet', { name: character.name })"
        class="w-full rounded-xl"
    /></VModal>
  </div>
</template>
<style scoped>
.sheet-heading h2 {
  font-size: 23px;
  font-weight: 550;
  letter-spacing: -0.6px;
  margin-bottom: 8px;
}
.sheet-heading p {
  font-size: 13px;
  color: var(--ink-2);
  line-height: 1.7;
  margin-bottom: 28px;
}
.sheet-heading p span {
  color: var(--sage-ink, #b5cbbb);
}
.sheet-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 290px;
  gap: 28px;
  align-items: start;
}
.sheet-canvas {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--panel-bg, #191b1c);
}
.sheet-image {
  display: block;
  width: 100%;
  cursor: zoom-in;
}
.sheet-image img {
  width: 100%;
}
.sheet-draft {
  padding: 20px;
  background: #eae8e2;
}
.sheet-row > span {
  color: #5d625e;
  font-size: 10px;
  display: block;
  margin-bottom: 8px;
}
.sheet-row + .sheet-row {
  margin-top: 18px;
}
.sheet-row > div {
  display: flex;
  gap: 8px;
}
.sheet-row img {
  min-width: 0;
  flex: 1;
  width: 0;
  height: 130px;
  object-fit: contain;
  background: #deddd7;
  border-radius: 3px;
}
.sheet-row:nth-child(2) img {
  height: 220px;
}
.sheet-draft-label {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 20px;
  font-size: 11px;
  color: #727971;
}
.sheet-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 16px;
  font-size: 10px;
  color: var(--ink-3);
}
.sheet-caption a {
  display: flex;
  align-items: center;
  min-height: 32px;
  gap: 5px;
  color: var(--ink-2);
}
.sheet-details {
  display: flex;
  flex-direction: column;
  gap: 18px;
  border: 1px solid var(--line);
  padding: 20px;
  border-radius: 16px;
  background: var(--panel-bg, #191b1c);
}
.sheet-identity {
  display: flex;
  align-items: center;
  gap: 12px;
}
.sheet-identity img {
  width: 44px;
  height: 48px;
  object-fit: cover;
  border-radius: 8px;
}
.sheet-identity strong {
  display: block;
  font-weight: 500;
  font-size: 15px;
}
.sheet-identity span {
  display: block;
  font-size: 12px;
  color: var(--sage-ink, #a7c4b0);
  margin-top: 4px;
}
.sheet-source {
  border-block: 1px solid var(--line);
  padding-block: 14px;
}
.sheet-source > div {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 12px;
}
.sheet-source > div + div {
  margin-top: 15px;
}
.sheet-source svg {
  color: var(--sage-ink, #a7c4b0);
}
.sheet-source span {
  flex: 1;
}
.sheet-source small {
  display: block;
  color: var(--ink-3);
  font-size: 10px;
  margin-top: 2px;
}
.sheet-source button {
  min-width: 36px;
  min-height: 32px;
  color: var(--ink-3);
  font-size: 11px;
}
.sheet-source button:hover {
  color: var(--ink);
}
.sheet-explanation {
  color: var(--ink-3);
  font-size: 11px;
  line-height: 1.7;
}
.rebuild-sheet {
  display: flex;
  min-height: 32px;
  align-items: center;
  justify-content: center;
  gap: 7px;
  font-size: 11px;
  color: var(--ink-2);
}
.saved-character {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--sage-ink, #a7c4b0);
  font-size: 12px;
}
@media (max-width: 900px) {
  .sheet-layout {
    grid-template-columns: 1fr;
  }
}
.sheet-heading p, .sheet-identity { overflow-wrap: anywhere; }
.sheet-canvas, .sheet-details, .sheet-identity > div { min-width: 0; }
.sheet-identity img, .sheet-source svg, .sheet-source button { flex-shrink: 0; }
.sheet-source span { min-width: 0; }
.sheet-caption { flex-wrap: wrap; gap: 2px 10px; padding-block: 8px; }
.sheet-caption a { margin-left: auto; flex-shrink: 0; }
@media (max-width: 900px) { .sheet-layout { grid-template-columns: minmax(0, 1fr); } }

</style>
