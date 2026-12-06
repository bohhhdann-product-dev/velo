<script setup lang="ts">
import VModal from '~/shared/ui/VModal.vue'
import { useWorkspaceStore } from '~/stores/workspace'
import { useLocale } from '~/shared/i18n/useLocale'
import HoverVideo from '~/shared/media/HoverVideo.vue'
const props = defineProps<{ open: boolean; generationId: string; takeId: string }>()
const emit = defineEmits<{ close: [] }>()
const workspace = useWorkspaceStore()
const { locale } = useLocale()
const label = (en: string, uk: string) => locale.value === 'uk' ? uk : en
interface Target { assetId: string; name: string; mediaType: 'image' | 'video'; url: string; reported: boolean }
const targets = ref<Target[]>([])
const selected = shallowRef('')
const note = shallowRef('')
const busy = shallowRef(false)
const error = shallowRef('')
const sent = shallowRef(false)
const path = computed(() => `/api/generations/${encodeURIComponent(props.generationId)}/takes/${encodeURIComponent(props.takeId)}/reports`)
watch(() => [props.open, props.takeId, workspace.sessionVersion] as const, async ([open], _old, cleanup) => {
  let current = true
  cleanup(() => { current = false })
  if (!open) return
  const session = workspace.sessionVersion
  targets.value = []; selected.value = ''; note.value = ''; error.value = ''; sent.value = false; busy.value = true
  try {
    const result = await workspace.request<{ targets: Target[]; eligible: boolean; reason?: string }>(path.value)
    workspace.assertSession(session)
    if (!current) return
    targets.value = result.targets
    if (!result.eligible) error.value = result.reason ?? label('This take cannot be reported.', 'Цей результат не можна надіслати на перевірку.')
  } catch (cause) {
    if (current) error.value = cause instanceof Error ? cause.message : label('Could not load references.', 'Не вдалося завантажити референси.')
  } finally { if (current) busy.value = false }
})
async function submit() {
  if (!selected.value || busy.value) return
  busy.value = true; error.value = ''
  const takeId = props.takeId
  const session = workspace.sessionVersion
  try {
    await workspace.request(path.value, { method: 'POST', body: { assetId: selected.value, note: note.value.trim() || undefined } })
    workspace.assertSession(session)
    if (props.takeId === takeId && props.open) sent.value = true
  } catch (cause) {
    if (props.takeId === takeId && props.open) error.value = cause instanceof Error ? cause.message : label('Could not send the report.', 'Не вдалося надіслати звернення.')
  } finally { if (props.takeId === takeId) busy.value = false }
}
</script>
<template>
  <VModal :open="open" :title="label('Report reference', 'Повідомити про референс')" @update:open="!$event && emit('close')">
    <div class="report-form" @pointerdown.stop @keydown.stop @wheel.stop>
      <p v-if="sent" role="status">{{ label('Report received. Your reference is saved for review. This does not restart the generation.', 'Звернення отримано. Референс збережено для перевірки. Генерація не запускається повторно.') }}</p>
      <template v-else>
        <p>{{ label('Choose the reference you think caused the refusal. Your original file stays unchanged.', 'Оберіть референс, який, на вашу думку, спричинив відмову. Оригінал файлу не зміниться.') }}</p>
        <p v-if="busy && !targets.length" role="status">{{ label('Loading…', 'Завантаження…') }}</p>
        <div class="report-targets"><button v-for="target in targets" :key="target.assetId" type="button" :aria-pressed="selected === target.assetId" :disabled="target.reported || busy" @click="selected = target.assetId">
          <HoverVideo v-if="target.mediaType === 'video'" :src="target.url" :label="target.name" />
          <img v-else :src="target.url" alt="" loading="lazy" />
          <span>{{ target.name }}{{ target.reported ? label(' · Reported', ' · Надіслано') : '' }}</span>
        </button></div>
        <label>{{ label('Note (optional)', 'Коментар (необов’язково)') }}<textarea v-model="note" maxlength="1000" rows="3" :disabled="busy" /></label>
        <p v-if="error" role="alert" class="report-error">{{ error }}</p>
        <button type="button" class="report-submit" :disabled="busy || !selected" @click="submit">{{ busy ? label('Sending…', 'Надсилання…') : label('Send report', 'Надіслати') }}</button>
      </template>
    </div>
  </VModal>
</template>
<style scoped>
.report-form { display:grid; gap:16px; font-size:13px; line-height:1.5; }
.report-form p { color:var(--ink-2); }
.report-targets { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; max-height:300px; overflow:auto; }
.report-targets button { min-width:0; border:1px solid var(--line); border-radius:10px; overflow:hidden; }
.report-targets button[aria-pressed=true] { border-color:var(--accent); box-shadow:0 0 0 1px var(--accent); }
.report-targets button:disabled { opacity:.5; }
.report-targets img, .report-targets :deep(.hover-video) { width:100%; height:100px; object-fit:cover; }
.report-targets span { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; padding:7px; }
.report-form label { display:grid; gap:6px; }
.report-form textarea { padding:10px; border:1px solid var(--line); border-radius:10px; background:var(--field-bg, var(--surface-2)); color:var(--ink); resize:vertical; }
.report-form .report-error { color:var(--danger,#cf6b6b); }
.report-submit { justify-self:end; padding:9px 16px; border-radius:12px; background:var(--accent); color:var(--accent-ink, #09200f); }
.report-submit:disabled { opacity:.4; }
</style>
