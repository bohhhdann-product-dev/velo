<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { Images, Search, Trash2, Upload } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import AssetFavoriteButton from '~/features/workspace/AssetFavoriteButton.vue'
import VButton from '~/shared/ui/VButton.vue'
import { timeAgo } from '~/shared/utils/time'
import { useStudioStore } from '~/stores/studio'

const studio = useStudioStore()

onMounted(() => studio.seed())

const mediaFilter = shallowRef<'all' | 'image' | 'video'>('all')
const search = shallowRef('')
const visibleItems = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return studio.library.filter(item =>
    (mediaFilter.value === 'all' || (item.mediaType ?? 'image') === mediaFilter.value)
    && (!query || item.name.toLocaleLowerCase().includes(query)))
})
const filters = [{ value: 'all', label: 'All' }, { value: 'image', label: 'Images' }, { value: 'video', label: 'Videos' }] as const
const fileInput = ref<HTMLInputElement | null>(null)

const uploading = shallowRef(false)
const removing = shallowRef<string | null>(null)
async function onFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (uploading.value) return
  uploading.value = true
  let added = 0
  try {
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue
      await studio.uploadLibraryItem(file)
      added++
    }
    if (added) toast(t('Added {count} to your library', { count: added }))
    else if (files.length) toast.error(t('Choose an image file.'))
  } catch (cause) {
    toast.error(t(cause instanceof Error ? cause.message : 'Upload failed.'))
  } finally {
    uploading.value = false
  }
}
async function remove(id: string) {
  if (removing.value) return
  removing.value = id
  try {
    await studio.removeLibraryItemAsync(id)
  } catch (cause) {
    toast.error(t(cause instanceof Error ? cause.message : 'Could not remove this image.'))
  } finally {
    removing.value = null
  }
}
</script>

<template>
  <div class="collection-page">
    <header class="collection-header">
      <div>
        <p class="collection-eyebrow">{{ t('Your workspace') }}</p>
        <h1>
          {{ t('Library') }}<span>{{ studio.library.length }}</span>
        </h1>
        <p class="collection-description">
          {{ t('A place for your inspiration. Connect these images to any generator.') }}
        </p>
      </div>
      <VButton variant="primary" :disabled="uploading" @click="fileInput?.click()"
        ><Upload class="size-4" /> {{ uploading ? t('Uploading…') : t('Upload images') }}</VButton
      >
      <input
        ref="fileInput"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        class="hidden"
        @change="onFiles"
      />
    </header>
    <div class="collection-section">
      <div class="library-filters" role="group" :aria-label="t('Reference type')">
        <button v-for="filter in filters" :key="filter.value" type="button" :aria-pressed="mediaFilter === filter.value" @click="mediaFilter = filter.value">{{ t(filter.label) }}</button>
      </div>
      <label class="library-search"><Search class="size-4" /><input v-model="search" type="search" :placeholder="t('Search references')" :aria-label="t('Search references')" /></label>
    </div>
    <div v-if="visibleItems.length" class="collection-grid">
      <article v-for="item in visibleItems" :key="item.id" class="library-card group">
        <div class="library-media">
          <video v-if="item.mediaType === 'video'" :src="item.url" :poster="item.posterUrl ?? undefined" controls preload="metadata" :aria-label="item.name" class="size-full object-cover" />
          <img v-else :src="item.url" :alt="item.name" loading="lazy" />
          <AssetFavoriteButton v-if="studio.live" :id="item.id" :favorite="item.favorite" />
          <button
            type="button"
            class="library-remove"
            :aria-label="t('Remove {name}', { name: item.name })"
            :disabled="Boolean(removing)"
            @click="remove(item.id)"
          >
            <Trash2 class="size-4" />
          </button>
        </div>
        <div class="library-caption">
          <span>{{ item.name }}</span
          ><small>{{ timeAgo(item.createdAt, locale) }}</small>
        </div>
      </article>
    </div>
    <div v-else-if="studio.library.length" class="collection-empty">
      <Search class="size-8" />
      <h2>{{ t('No matching references') }}</h2>
      <p>{{ t('Try another search or reference type.') }}</p>
      <VButton @click="search = ''; mediaFilter = 'all'">{{ t('Clear filters') }}</VButton>
    </div>
    <div v-else class="collection-empty">
      <Images class="size-8" />
      <h2>{{ t('Make room for inspiration') }}</h2>
      <p>{{ t('Upload an image to use as a reference on your canvas.') }}</p>
    </div>
  </div>
</template>

<style scoped>
.collection-section { gap: 16px; flex-wrap: wrap; }
.library-filters { display: flex; gap: 4px; padding: 3px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface-2); }
.library-filters button { min-height: 34px; padding: 0 14px; border-radius: 7px; color: var(--ink-3); font-size: 12px; }
.library-filters button[aria-pressed="true"] { color: var(--ink); background: var(--surface-3); box-shadow: 0 1px 3px #0001; }
.library-search { display: flex; align-items: center; gap: 9px; color: var(--ink-3); border: 1px solid var(--line); border-radius: 10px; padding: 0 12px; width: min(100%, 300px); }
.library-search input { width: 100%; min-width: 0; min-height: 40px; background: transparent; color: var(--ink); font-size: 12px; outline: none; }
.library-search:focus-within { border-color: var(--sage-ink); }
</style>
