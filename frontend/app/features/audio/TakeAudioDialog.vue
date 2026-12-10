<script setup lang="ts">
import { computed, shallowRef, watch, onBeforeUnmount } from 'vue'
import { AudioLines, Check, LoaderCircle } from 'lucide-vue-next'
import VModal from '~/shared/ui/VModal.vue'
import { useWorkspaceStore } from '~/stores/workspace'
import { useLocale } from '~/shared/i18n/useLocale'
import { isDefinitiveRejection } from '~/shared/api/workspace'
import { AUDIO_SCRIPT_LIMIT, AUDIO_VERSION_LIMIT, audioFailureKind } from '~/entities/studio/audio'

const props = defineProps<{ takeId: string; open: boolean }>()
const emit = defineEmits<{ close: []; updated: [] }>()
const workspace = useWorkspaceStore(), { locale } = useLocale()
const copy = (en: string, uk: string) => locale.value === 'uk' ? uk : en
interface AudioState {
  script: string; enabled: boolean; reason: string | null;
  quote: { totalTokens: number; version: string } | null; activeFixId: string | null;
  activeAssetId: string; originalUrl: string;
  fixes: { id: string; status: string; script: string; url: string | null; errorCode: string | null; priceTokens: number; createdAt: string }[]
}
const state = shallowRef<AudioState | null>(null), script = shallowRef(''), error = shallowRef('')
const loading = shallowRef(false), busy = shallowRef(false)
const pending = shallowRef<{ requestId: string; script: string; expectedPriceTokens: number; pricingVersion: string } | null>(null)
let epoch = 0, timer: ReturnType<typeof setTimeout> | undefined
const open = computed({ get: () => props.open, set: value => { if (!value) emit('close') } })
const active = computed(() => state.value?.fixes.some(f => ['queued','preparing','submitting','ingesting','unknown'].includes(f.status)) ?? false)
const completed = computed(() => state.value?.fixes.filter(f => f.status === 'done') ?? [])
const versionsFull = computed(() => completed.value.length >= AUDIO_VERSION_LIMIT)
const previewUrl = computed(() => state.value?.activeFixId ? state.value.fixes.find(f => f.id === state.value?.activeFixId)?.url : state.value?.originalUrl)
const failed = computed(() => state.value?.fixes.filter(f => f.status === 'failed') ?? [])
const running = computed(() => state.value?.fixes.find(f => ['queued','preparing','submitting','ingesting','unknown'].includes(f.status)))
const available = computed(() => state.value?.enabled && state.value.quote && !active.value && !busy.value && !versionsFull.value && script.value.trim() && [...script.value].length <= AUDIO_SCRIPT_LIMIT)
const reason = computed(() => state.value?.reason === 'audio_delivery_unavailable'
  ? copy('Audio improvement will be available when private video delivery is connected.', 'Покращення звуку стане доступним після підключення приватного сховища відео.')
  : state.value?.reason === 'audio_tools_unavailable'
    ? copy('Audio processing is not available on this server yet.', 'Обробка звуку на цьому сервері ще не доступна.')
    : copy('Audio improvement is not enabled yet. Your original video is unchanged.', 'Покращення звуку ще не ввімкнено. Оригінальне відео збережено.'))
function stopPolling() { if (timer) clearTimeout(timer); timer = undefined }
async function refresh(initial = false) {
  const version = epoch, session = workspace.sessionVersion, path = `/api/takes/${encodeURIComponent(props.takeId)}/audio`
  if (initial) loading.value = true
  try {
    const next = await workspace.request<AudioState>(path)
    if (version !== epoch || session !== workspace.sessionVersion || !props.open) return
    if (state.value && state.value.activeAssetId !== next.activeAssetId) emit('updated')
    state.value = next
    if (initial && !pending.value) script.value = next.script
    stopPolling()
    if (next.fixes.some(f => ['queued','preparing','submitting','ingesting'].includes(f.status))) timer = setTimeout(() => refresh(), 3000)
  } catch (cause) { if (version === epoch) error.value = cause instanceof Error ? cause.message : copy('Could not load audio versions.', 'Не вдалося завантажити версії звуку.') }
  finally { if (version === epoch) loading.value = false }
}
watch(() => [props.open, props.takeId, workspace.sessionVersion] as const, ([isOpen, id, session], previous) => {
  epoch++; stopPolling(); error.value = ''; busy.value = false
  if (!previous || id !== previous[1] || session !== previous[2]) { state.value = null; pending.value = null; script.value = '' }
  if (isOpen && workspace.userId) void refresh(true)
}, { immediate: true })
onBeforeUnmount(() => { epoch++; stopPolling() })
async function start() {
  if ((!available.value && !pending.value) || busy.value || !state.value?.quote) return
  pending.value ??= { requestId: crypto.randomUUID(), script: script.value, expectedPriceTokens: state.value.quote.totalTokens, pricingVersion: state.value.quote.version }
  const version = epoch
  busy.value = true; error.value = ''
  try {
    await workspace.request(`/api/takes/${encodeURIComponent(props.takeId)}/audio`, { method: 'POST', body: pending.value })
    if (version !== epoch) return
    pending.value = null; await refresh()
  } catch (cause) {
    if (version !== epoch) return
    if (isDefinitiveRejection(cause)) pending.value = null
    if ((cause as { code?: string })?.code === 'price_changed') {
      // Invalidate the old quote before refresh; a failed GET must not re-enable stale pricing.
      if (state.value) state.value = { ...state.value, quote: null }
      error.value = copy('The price changed. Review the new price before starting.', 'Ціна змінилася. Перевірте нову ціну перед запуском.')
      await refresh()
      return
    }
    error.value = cause instanceof Error ? cause.message : copy('Could not start audio improvement.', 'Не вдалося запустити покращення звуку.')
  } finally { if (version === epoch) busy.value = false }
}
async function select(audioFixId: string | null) {
  if (busy.value) return
  const version = epoch; busy.value = true; error.value = ''
  try {
    const next = await workspace.request<AudioState>(`/api/takes/${encodeURIComponent(props.takeId)}/audio`, { method: 'PUT', body: { audioFixId } })
    if (version !== epoch) return
    state.value = next; emit('updated')
  } catch (cause) { if (version === epoch) error.value = cause instanceof Error ? cause.message : copy('Could not switch audio.', 'Не вдалося змінити звук.') }
  finally { if (version === epoch) busy.value = false }
}
function failureNote(code: string | null) {
  const kind = audioFailureKind(code)
  if (kind === 'speech') return copy('Add the exact spoken words in quotes, or describe a soundtrack without dialogue. Reserved tokens were returned.', 'Додайте точні репліки в лапках або опишіть звук без діалогів. Зарезервовані токени повернуто.')
  if (kind === 'moderation') return copy('The audio request did not pass moderation. Review the script before trying again. Reserved tokens were returned.', 'Запит на звук не пройшов модерацію. Перевірте сценарій перед новою спробою. Зарезервовані токени повернуто.')
  return copy('An audio edit could not be completed. Reserved tokens were returned.', 'Не вдалося завершити покращення звуку. Зарезервовані токени повернуто.')
}
</script>

<template>
  <VModal v-model:open="open" :title="copy('Improve audio', 'Покращити звук')" wide>
    <p class="text-sm text-ink-2 mb-5">{{ copy('Rewrite the sound while keeping every frame. You can return to the original at any time.', 'Змініть звук, зберігаючи кожен кадр. До оригіналу можна повернутися будь-коли.') }}</p>
    <p v-if="loading && !state" class="flex items-center gap-2 text-ink-2" role="status"><LoaderCircle class="size-4 animate-spin" />{{ copy('Loading…', 'Завантаження…') }}</p>
    <template v-if="state">
      <video v-if="previewUrl" :key="previewUrl" :src="previewUrl" controls playsinline preload="metadata" class="w-full max-h-64 object-contain bg-black rounded-xl mb-5" />
      <label for="take-audio-script" class="block text-sm font-medium mb-2">{{ copy('Audio script', 'Звуковий сценарій') }}</label>
      <textarea id="take-audio-script" v-model="script" :disabled="busy || !!pending || active" rows="8" :maxlength="AUDIO_SCRIPT_LIMIT * 2" aria-describedby="take-audio-script-hint"
        class="w-full min-h-40 resize-y rounded-xl border border-line bg-surface-2 p-3 text-sm leading-relaxed outline-none focus:border-accent disabled:opacity-60" />
      <div class="flex flex-wrap items-center justify-between gap-3 mt-2 text-xs text-ink-3"><span>Seed Audio 1.5</span><span>{{ [...script].length.toLocaleString() }} / {{ AUDIO_SCRIPT_LIMIT.toLocaleString() }}</span></div>
      <p id="take-audio-script-hint" class="text-xs text-ink-2 mt-2">{{ copy('Put spoken words in quotes. For a video without dialogue, describe the ambience, music or sound effects.', 'Запишіть репліки в лапках. Для відео без діалогів опишіть атмосферу, музику або звукові ефекти.') }}</p>
      <p v-if="versionsFull" class="text-sm text-ink-2 mt-4" role="status">{{ copy(`This take has ${AUDIO_VERSION_LIMIT} improved versions. Choose a saved version below.`, `У цього відео вже ${AUDIO_VERSION_LIMIT} покращених версій звуку. Виберіть збережену версію нижче.`) }}</p>
      <p v-if="!state.enabled" class="text-sm text-ink-2 mt-4">{{ reason }}</p>
      <p v-if="running" class="text-sm text-ink-2 mt-4" role="status">{{ running.status === 'unknown'
        ? copy('The provider has not confirmed this request. It will not be submitted again automatically; contact support to reconcile it.', 'Провайдер не підтвердив цей запит. Повторного запуску не буде; зверніться до підтримки для перевірки.')
        : copy('Creating the new soundtrack… You can close this window.', 'Створюємо нову звукову доріжку… Це вікно можна закрити.') }}</p>
      <p v-if="pending" class="text-sm text-ink-2 mt-4">{{ copy('The last request was not confirmed. Retry uses the same request, without creating another charge.', 'Останній запит не підтверджено. Повторна спроба перевірить той самий запит без нового списання.') }}</p>
      <div class="flex justify-end mt-5">
        <button type="button" :disabled="(!available && !pending) || busy" @click="start"
          class="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-on-accent font-medium disabled:opacity-40 disabled:cursor-not-allowed">
          <LoaderCircle v-if="busy" class="size-4 animate-spin" /><AudioLines v-else class="size-4" />
          {{ pending ? copy('Retry request', 'Повторити запит') : copy('Improve audio', 'Покращити звук') }}
          <span v-if="state.quote && !pending" class="opacity-80">· {{ state.quote.totalTokens }} {{ copy('tokens', 'токенів') }}</span>
        </button>
      </div>
      <div v-if="state.fixes.length" class="border-t border-line mt-6 pt-5">
        <h3 class="text-sm font-medium mb-3">{{ copy('Audio versions', 'Версії звуку') }}</h3>
        <div class="space-y-2">
          <button type="button" :disabled="busy" @click="select(null)" class="audio-version" :aria-pressed="state.activeFixId === null"><span>{{ copy('Original', 'Оригінал') }}</span><Check v-if="state.activeFixId === null" class="size-4 text-accent" /></button>
          <button v-for="(fix, index) in completed" :key="fix.id" type="button" :disabled="busy" @click="select(fix.id)" class="audio-version" :aria-pressed="state.activeFixId === fix.id"><span>{{ copy('Improved audio', 'Покращений звук') }} {{ completed.length - index }}</span><Check v-if="state.activeFixId === fix.id" class="size-4 text-accent" /></button>
          <p v-for="fix in failed" :key="fix.id" class="text-xs text-ink-3" role="status">{{ failureNote(fix.errorCode) }}</p>
        </div>
      </div>
    </template>
    <p v-if="error" role="alert" class="mt-4 text-sm text-red-500">{{ error }}</p>
  </VModal>
</template>

<style scoped>
.audio-version { display: flex; align-items: center; justify-content: space-between; gap: 1rem; width: 100%; padding: .75rem; border: 1px solid var(--color-line); border-radius: .75rem; font-size: .875rem; text-align: left; }
.audio-version:hover { background: var(--color-surface-2); }
.audio-version[aria-pressed="true"] { border-color: var(--color-accent); }
</style>
