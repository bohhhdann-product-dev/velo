<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { Download, Heart } from 'lucide-vue-next'
import VButton from '~/shared/ui/VButton.vue'
import VModal from '~/shared/ui/VModal.vue'
import VProgressiveImage from '~/shared/ui/VProgressiveImage.vue'
import type { Generation, Take } from '~/entities/studio/types'
import { useStudioStore } from '~/stores/studio'

const props = defineProps<{ take: Take | null; generation: Generation | null }>()

const emit = defineEmits<{ close: [] }>()

const studio = useStudioStore()

const open = computed({
  get: () => props.take !== null,
  set: (value) => {
    if (!value) emit('close')
  },
})

const isVideo = computed(() => props.generation?.draft.mode === 'video')
</script>

<template>
  <VModal v-model:open="open" :title="isVideo ? t('Video preview') : t('Image preview')" wide>
    <template v-if="take && generation">
      <div
        class="flex max-h-[70vh] items-center justify-center overflow-hidden rounded-(--radius-md) bg-black"
      >
        <video
          v-if="isVideo && take.url"
          :src="take.url"
          :poster="take.posterUrl ?? undefined"
          controls
          autoplay
          class="max-h-[70vh] w-full object-contain"
        />
        <VProgressiveImage
          v-else-if="take.url"
          :src="take.viewUrl ?? take.url"
          :preview-src="take.previewUrl"
          :fallback-src="take.url"
          :alt="generation.draft.prompt || t('Generated image preview')"
          class="max-h-[70vh] w-full object-contain"
        />
      </div>

      <div class="preview-footer flex items-start justify-between gap-4 pt-4">
        <p class="line-clamp-2 text-[14px] leading-relaxed text-ink-2">
          {{ generation.draft.prompt }}
        </p>
        <div class="preview-actions flex items-center gap-2">
          <VButton variant="soft" size="sm" :disabled="studio.favoritePending[take.id]" @click="studio.toggleFavorite(take.id)">
            <Heart class="size-4" :class="take.favorite ? 'fill-danger text-danger' : ''" />
            {{ take.favorite ? t('Saved') : t('Save') }}
          </VButton>
          <a
            v-if="take.url"
            :href="take.assetId ? `/api/assets/${encodeURIComponent(take.assetId)}/file?variant=source` : take.url"
            download
            class="preview-download inline-flex min-h-8 items-center gap-1.5 rounded-(--radius-xs) bg-accent px-3.5 text-[13px] font-medium text-black hover:bg-accent-hover"
          >
            <Download class="size-4" />
            {{ t('Download') }}
          </a>
        </div>
      </div>
    </template>
  </VModal>
</template>

<style scoped>
.bg-accent.text-black {
  color: var(--accent-ink, #000);
}
.preview-footer { flex-wrap: wrap; }
.preview-footer > p { flex: 1 1 220px; min-width: 0; overflow-wrap: anywhere; }
.preview-actions { flex-wrap: wrap; max-width: 100%; margin-left: auto; }
.preview-download { padding-block: 6px; max-width: 100%; overflow-wrap: anywhere; text-align: center; }
.preview-download > svg { flex-shrink: 0; }

</style>
