<script setup lang="ts">
import { SlidersHorizontal } from 'lucide-vue-next'
import { useLocale } from '~/shared/i18n/useLocale'
import VModal from '~/shared/ui/VModal.vue'
import { CAMERA_MOVES, FILM_COLORS, FILM_LIGHTING, FILM_GENRES, FILM_CAMERAS, applyFilmSetup, filmSetupText } from '~/entities/studio/filmSetup'
const props = defineProps<{ prompt: string; duration: number }>()
const emit = defineEmits<{ apply: [prompt: string] }>()
const { locale } = useLocale()
const open = shallowRef(false)
const setup = reactive({ moves: [] as string[], lighting: '', color: '', lens: '', genre: '', era: '', pace: '', camera: '', aperture: '' })
const previous = shallowRef('')
const preview = computed(() => filmSetupText(setup, props.duration))
const label = (en: string, uk: string) => locale.value === 'uk' ? uk : en
function toggleMove(id: string) {
  const at = setup.moves.indexOf(id)
  if (at !== -1) setup.moves.splice(at, 1)
  else if (setup.moves.length < 3) setup.moves.push(id)
}
function apply() {
  emit('apply', applyFilmSetup(props.prompt, preview.value, previous.value))
  previous.value = preview.value
  open.value = false
}
</script>
<template>
  <button type="button" class="film-trigger" @pointerdown.stop @click="open = true">
    <SlidersHorizontal :size="14" />{{ label('Film setup', 'Налаштування кадру') }}
  </button>
  <VModal v-model:open="open" :title="label('Film setup', 'Налаштування кадру')">
    <div class="film-options" @pointerdown.stop @keydown.stop @wheel.stop>
      <div class="film-settings-grid">
        <label class="film-label">{{ label('Genre', 'Жанр') }}<select v-model="setup.genre"><option value="">{{ label('Auto','Автоматично') }}</option><option v-for="item in FILM_GENRES" :key="item.id" :value="item.id">{{ locale === 'uk' ? item.uk : item.en }}</option></select></label>
        <label class="film-label">{{ label('Era', 'Епоха') }}<select v-model="setup.era"><option value="">{{ label('Auto','Автоматично') }}</option><option value="present day">{{ label('Present day','Сучасність') }}</option><option v-for="era in ['1970s','1980s','1990s','2000s']" :key="era" :value="era">{{ locale === 'uk' ? `${era.slice(0,4)}-ті` : era }}</option></select></label>
        <label class="film-label">{{ label('Pace','Темп') }}<select v-model="setup.pace"><option value="">{{ label('Auto','Автоматично') }}</option><option value="calm">{{ label('Calm','Спокійний') }}</option><option value="steady">{{ label('Steady','Рівномірний') }}</option><option value="energetic">{{ label('Energetic','Енергійний') }}</option></select></label>
        <label class="film-label">{{ label('Camera','Камера') }}<select v-model="setup.camera"><option value="">{{ label('Auto','Автоматично') }}</option><option v-for="item in FILM_CAMERAS" :key="item.id" :value="item.id">{{ locale === 'uk' ? item.uk : item.en }}</option></select></label>
        <label class="film-label">{{ label('Aperture','Діафрагма') }}<select v-model="setup.aperture"><option value="">{{ label('Auto','Автоматично') }}</option><option v-for="value in ['1.4','2.8','5.6']" :key="value" :value="value">f/{{ value }}</option></select></label>
      <label class="film-label">{{ label('Lens', 'Об’єктив') }}
        <select v-model="setup.lens"><option value="">{{ label('Auto', 'Автоматично') }}</option><option value="wide">24 mm</option><option value="natural">35 mm</option><option value="portrait">85 mm</option></select>
      </label>
      </div>
      <fieldset><legend>{{ label('Camera movement · up to 3, in order', 'Рух камери · до 3, за порядком') }}</legend>
        <div class="film-choices"><button v-for="move in CAMERA_MOVES" :key="move.id" type="button" :aria-pressed="setup.moves.includes(move.id)" :disabled="setup.moves.length === 3 && !setup.moves.includes(move.id)" @click="toggleMove(move.id)">
          <span v-if="setup.moves.includes(move.id)">{{ setup.moves.indexOf(move.id) + 1 }} · </span>{{ locale === 'uk' ? move.uk : move.en }}
        </button></div>
      </fieldset>
      <fieldset><legend>{{ label('Lighting', 'Освітлення') }}</legend><div class="film-choices">
        <button type="button" :aria-pressed="!setup.lighting" @click="setup.lighting = ''">{{ label('Auto', 'Автоматично') }}</button>
        <button v-for="item in FILM_LIGHTING" :key="item.id" type="button" :aria-pressed="setup.lighting === item.id" @click="setup.lighting = item.id">{{ locale === 'uk' ? item.uk : item.en }}</button>
      </div></fieldset>
      <fieldset><legend>{{ label('Color grade', 'Кольорокорекція') }}</legend><div class="film-choices">
        <button type="button" :aria-pressed="!setup.color" @click="setup.color = ''">{{ label('Auto', 'Автоматично') }}</button>
        <button v-for="item in FILM_COLORS" :key="item.id" type="button" :aria-pressed="setup.color === item.id" @click="setup.color = item.id"><span class="film-swatch" :style="{ background: item.color }" />{{ locale === 'uk' ? item.uk : item.en }}</button>
      </div></fieldset>
      <p class="film-note">{{ label('Adds editable camera directions to your prompt. It does not change the generation price.', 'Додає до промпта вказівки для камери, які можна редагувати. Ціна генерації не змінюється.') }}</p>
      <pre v-if="preview" class="film-preview">{{ preview }}</pre>
      <button type="button" class="film-apply" :disabled="!preview && !previous" @click="apply">{{ label('Apply to prompt', 'Додати до промпта') }}</button>
    </div>
  </VModal>
</template>
<style scoped>
.film-trigger { display:flex; align-items:center; gap:7px; margin:0 18px 14px; font-size:12px; color:var(--ink-2); }
.film-trigger:hover { color:var(--ink); }
.film-options { display:grid; gap:22px; }
.film-settings-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
.film-settings-grid select { min-width:0; width:100%; }
.film-label { display:grid; gap:8px; font-size:13px; }
.film-label select { padding:10px; border:1px solid var(--line); border-radius:10px; background:var(--field-bg, var(--surface-2)); color:var(--ink); }
.film-options fieldset { border:0; min-width:0; padding:0; }
.film-options legend { font-size:13px; color:var(--ink-2); margin-bottom:10px; }
.film-choices { display:flex; flex-wrap:wrap; gap:8px; }
.film-choices button { display:flex; align-items:center; gap:6px; padding:8px 12px; border-radius:10px; border:1px solid var(--line); font-size:13px; }
.film-choices button[aria-pressed=true] { background:var(--surface-3); border-color:var(--accent); }
.film-choices button:disabled { opacity:.4; }
.film-swatch { width:12px; height:12px; border-radius:50%; }
.film-note { font-size:12px; color:var(--ink-2); line-height:1.5; }
.film-preview { font-family:inherit; font-size:12px; line-height:1.6; white-space:pre-wrap; max-height:180px; overflow:auto; padding:12px; background:var(--surface-2); border-radius:10px; }
.film-apply { justify-self:end; padding:10px 18px; border-radius:12px; color:var(--accent-ink, #09200f); background:var(--accent); font-weight:600; }
.film-apply:disabled { opacity:.4; }
</style>
