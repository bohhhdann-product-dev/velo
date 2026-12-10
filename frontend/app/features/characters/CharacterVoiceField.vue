<script setup lang="ts">
import { Mic, Upload, X } from 'lucide-vue-next'
import VButton from '~/shared/ui/VButton.vue'
import { useWorkspaceStore } from '~/stores/workspace'
import { useLocale } from '~/shared/i18n/useLocale'

interface Voice { assetId: string; name: string; durationMs: number; url: string }
const props = defineProps<{ characterId: string }>()
const workspace = useWorkspaceStore()
const { t } = useLocale()
const voice = shallowRef<Voice | null>(null)
const loading = shallowRef(true)
const busy = shallowRef(false)
const error = shallowRef('')
const pendingUpload = shallowRef<{ file: File; requestId: string } | null>(null)
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
let request = 0
let active = true
onBeforeUnmount(() => { active = false; request++ })
async function load() {
  const current = ++request
  const session = workspace.sessionVersion
  voice.value = null
  pendingUpload.value = null
  busy.value = false
  loading.value = true
  error.value = ''
  try {
    const result = await workspace.request<{ voice: Voice | null }>(`/api/characters/${encodeURIComponent(props.characterId)}/voice`)
    if (active && current === request && session === workspace.sessionVersion) voice.value = result.voice
  } catch (cause) {
    if (active && current === request && session === workspace.sessionVersion) error.value = cause instanceof Error ? cause.message : 'Could not load the voice.'
  } finally { if (active && current === request) loading.value = false }
}
watch(() => [props.characterId, workspace.sessionVersion], load, { immediate: true })
async function upload(event?: Event) {
  if (busy.value) return
  if (event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (file.size > 10 * 1024 * 1024) { error.value = 'Choose an audio file smaller than 10 MB.'; return }
    pendingUpload.value = { file, requestId: crypto.randomUUID() }
  }
  if (!pendingUpload.value) return
  const current = ++request
  const session = workspace.sessionVersion
  busy.value = true
  error.value = ''
  const form = new FormData()
  form.set('file', pendingUpload.value.file)
  form.set('requestId', pendingUpload.value.requestId)
  try {
    const result = await workspace.request<{ voice: Voice }>(`/api/characters/${encodeURIComponent(props.characterId)}/voice`, { method: 'PUT', body: form })
    if (active && current === request && session === workspace.sessionVersion) { voice.value = result.voice; pendingUpload.value = null }
  } catch (cause) {
    if (active && current === request && session === workspace.sessionVersion) error.value = cause instanceof Error ? cause.message : 'Could not save the voice.'
  } finally { if (active && current === request) busy.value = false }
}
async function remove() {
  if (busy.value) return
  const current = ++request
  const session = workspace.sessionVersion
  busy.value = true
  error.value = ''
  try {
    await workspace.request(`/api/characters/${encodeURIComponent(props.characterId)}/voice`, { method: 'DELETE' })
    if (active && current === request && session === workspace.sessionVersion) { voice.value = null; pendingUpload.value = null }
  } catch (cause) {
    if (active && current === request && session === workspace.sessionVersion) error.value = cause instanceof Error ? cause.message : 'Could not remove the voice.'
  } finally { if (active && current === request) busy.value = false }
}
</script>

<template>
  <section class="character-voice" aria-labelledby="character-voice-title">
    <div class="voice-heading"><Mic class="size-5" /><div><h2 id="character-voice-title">{{ t('Character voice') }}</h2><p>{{ t('Add a clear recording of your voice. The first 10 seconds guide supported video models.') }}</p></div></div>
    <p v-if="loading" role="status">{{ t('Loading voice…') }}</p>
    <div v-else-if="voice" class="voice-preview">
      <div><strong>{{ voice.name }}</strong><audio :key="voice.assetId" :src="voice.url" controls preload="none" :aria-label="t('Listen to character voice')" /></div>
      <button type="button" class="voice-remove" :disabled="busy" :aria-label="t('Remove voice')" @click="remove"><X class="size-4" /></button>
    </div>
    <p v-else class="voice-empty">{{ t('No voice selected. The video model uses its own voice.') }}</p>
    <div class="voice-actions">
      <VButton :disabled="busy || loading" @click="fileInput?.click()"><Upload class="size-4" />{{ busy ? t('Saving…') : voice ? t('Replace voice') : t('Upload voice') }}</VButton>
      <small>{{ t('WAV, MP3, M4A, Ogg or WebM · 2 seconds minimum · up to 10 MB') }}</small>
    </div>
    <input ref="fileInput" type="file" accept="audio/wav,audio/x-wav,audio/mpeg,audio/mp4,audio/ogg,audio/webm,.wav,.mp3,.m4a,.ogg,.webm" class="hidden" :disabled="busy" @change="upload" />
    <p v-if="error" role="alert" class="character-error">{{ t(error) }} <button v-if="pendingUpload" type="button" class="underline" :disabled="busy" @click="upload()">{{ t('Retry') }}</button><button v-else-if="!voice" type="button" class="underline" :disabled="busy" @click="load">{{ t('Try again') }}</button></p>
  </section>
</template>

<style scoped>
.character-voice { margin-top: 32px; padding: 24px; border: 1px solid var(--line); border-radius: 16px; background: var(--panel-bg); }
.voice-heading { display: flex; align-items: flex-start; gap: 12px; }
.voice-heading > svg { color: var(--sage-ink); flex-shrink: 0; margin-top: 2px; }
.voice-heading h2 { font-size: 16px; font-weight: 550; }
.voice-heading p, .voice-empty { color: var(--ink-3); font-size: 12px; line-height: 1.7; margin-top: 5px; }
.voice-empty { margin: 16px 0; }
.voice-preview { display: flex; gap: 16px; align-items: center; padding: 16px 0; }
.voice-preview > div { min-width: 0; flex: 1; }
.voice-preview strong { display: block; font-size: 12px; font-weight: 500; overflow-wrap: anywhere; margin-bottom: 10px; }
.voice-preview audio { width: min(100%, 420px); height: 36px; }
.voice-remove { display: grid; place-items: center; width: 40px; height: 40px; border: 1px solid var(--line); border-radius: 10px; flex-shrink: 0; }
.voice-actions { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.voice-actions small { font-size: 11px; color: var(--ink-3); }
</style>
