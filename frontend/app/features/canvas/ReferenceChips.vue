<script setup lang="ts">
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import { Plus, X, Clapperboard } from 'lucide-vue-next'
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()
interface ReferenceChip { edgeId: string; name: string; handle?: string; url: string; mediaType?: string; posterUrl?: string | null }
const props = defineProps<{ references: ReferenceChip[]; count: number; limit: number; disabled: boolean; reason: string; hint: string }>()
const emit = defineEmits<{ add: []; disconnect: [edgeId: string] }>()
const open = shallowRef(false)
const visible = computed(() => props.references.length > 4 ? props.references.slice(0, 3) : props.references)
watch(() => props.references.length, count => { if (count <= 4) open.value = false })
const hintFor = (reference: ReferenceChip) => reference.handle
  ? `${reference.name} · ${locale.value === 'uk' ? 'У промпті:' : 'Use in prompt:'} @${reference.handle}` : reference.name
</script>
<template>
  <section class="reference-section" @pointerdown.stop>
    <div class="reference-heading">
      <span>{{ t('References') }}</span>
      <span class="reference-count">{{ count }} / {{ limit }}</span>
      <button type="button" class="reference-add" :disabled="disabled" :title="reason" :aria-label="t('Add a reference')" @click="emit('add')"><Plus :size="14" /></button>
    </div>
    <p v-if="!references.length" class="reference-empty">{{ hint }}</p>
    <div v-else class="reference-grid">
      <div v-for="reference in visible" :key="reference.edgeId" class="reference-chip" :title="hintFor(reference)">
        <img v-if="reference.mediaType !== 'video' || reference.posterUrl" :src="reference.mediaType === 'video' ? reference.posterUrl ?? undefined : reference.url" alt="" draggable="false" />
        <Clapperboard v-if="reference.mediaType === 'video'" :size="11" class="clip-icon" />
        <span>{{ reference.name }}</span>
        <button type="button" :aria-label="t('Disconnect {name}', { name: reference.name })" @click="emit('disconnect', reference.edgeId)"><X :size="12" /></button>
      </div>
      <PopoverRoot v-if="references.length > 4" v-model:open="open">
        <PopoverTrigger class="reference-more">+{{ references.length - visible.length }} {{ locale === 'uk' ? 'ще' : 'more' }}</PopoverTrigger>
        <PopoverPortal><PopoverContent align="start" :side-offset="6" :collision-padding="12" class="reference-list" data-canvas-popover @pointerdown.stop @keydown.stop @wheel.stop>
          <p>{{ t('References') }} <span>{{ count }} / {{ limit }}</span></p>
          <div class="reference-grid">
            <div v-for="reference in references" :key="reference.edgeId" class="reference-chip" :title="hintFor(reference)">
              <img v-if="reference.mediaType !== 'video' || reference.posterUrl" :src="reference.mediaType === 'video' ? reference.posterUrl ?? undefined : reference.url" alt="" draggable="false" />
              <span>{{ reference.name }}</span>
              <button type="button" :aria-label="t('Disconnect {name}', { name: reference.name })" @click="emit('disconnect', reference.edgeId)"><X :size="12" /></button>
            </div>
          </div>
        </PopoverContent></PopoverPortal>
      </PopoverRoot>
    </div>
  </section>
</template>
<style scoped>
.reference-section { height: 104px; padding: 12px 16px; }
.reference-heading { display: flex; align-items: center; gap: 8px; height: 24px; color: var(--ink-2); font-size: 11px; }
.reference-count { margin-left: auto; color: var(--ink-3); font-variant-numeric: tabular-nums; }
.reference-add { display: grid; place-items: center; width: 24px; height: 24px; border: 1px solid var(--line); border-radius: 6px; }
.reference-add:hover:not(:disabled), .reference-more:hover { background: var(--surface-2); color: var(--ink); }
.reference-add:disabled { opacity: .4; }
.reference-empty { margin-top: 8px; max-width: 240px; color: var(--ink-3); font-size: 11px; line-height: 1.5; }
.reference-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 6px; margin-top: 6px; }
.reference-chip { display: flex; align-items: center; gap: 5px; height: 24px; min-width: 0; padding: 2px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface-2); color: var(--ink-2); }
.reference-chip img { width: 18px; height: 18px; flex-shrink: 0; object-fit: cover; border-radius: 3px; }
.reference-chip > span { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; }
.reference-chip button { display: grid; place-items: center; width: 20px; height: 20px; flex-shrink: 0; color: var(--ink-3); border-radius: 4px; }
.reference-chip button:hover { background: var(--surface-3); color: var(--ink); }
.reference-more { font-size: 11px; color: var(--ink-2); border-radius: 6px; border: 1px dashed var(--line); }
.clip-icon { flex-shrink: 0; }
:global(.reference-list) { width: min(360px, calc(100vw - 24px)); max-height: min(420px, var(--reka-popover-content-available-height)); overflow-y: auto; padding: 12px; border: 1px solid var(--line-strong); border-radius: 12px; background: var(--surface); color: var(--ink); box-shadow: var(--shadow-float); z-index: 110; }
.reference-list > p { display: flex; justify-content: space-between; font-size: 12px; }
.reference-list .reference-chip { height: 32px; }
.reference-list .reference-chip img { width: 24px; height: 24px; }
.reference-list .reference-chip > span { font-size: 11px; }
</style>
