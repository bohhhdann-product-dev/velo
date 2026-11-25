<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'
import type { AdminLegalHistoryResponse } from '~/entities/legal/acceptance'
import { useWorkspaceStore } from '~/stores/workspace'
import VButton from '~/shared/ui/VButton.vue'

const props = defineProps<{ userId: string; actorId: string }>()
const workspace = useWorkspaceStore()
const history = shallowRef<AdminLegalHistoryResponse | null>(null)
const loading = shallowRef(false)
const error = shallowRef('')
let epoch = 0

function utcTime(value: string) {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC') : 'Time unavailable'
}
const entries = computed(() => (history.value?.acceptances ?? []).map(entry => ({
  ...entry,
  time: utcTime(entry.acceptedAt),
  modeLabel: entry.mode === 'draft_acknowledgement' ? 'Draft acknowledgement' : 'Published terms',
  deviceLabel: [entry.device.browser, entry.device.os, entry.device.type].filter(Boolean).join(' · ') || 'Unavailable',
  snapshotUrl: `/legal/releases/${encodeURIComponent(entry.contentHash)}`,
})))

async function load() {
  const current = ++epoch
  const session = workspace.sessionVersion
  const target = props.userId
  const actor = props.actorId
  const isCurrent = () => current === epoch && session === workspace.sessionVersion && target === props.userId && actor === props.actorId
  history.value = null
  error.value = ''
  loading.value = false
  if (!target || !actor || workspace.userId !== actor) return
  loading.value = true
  try {
    const result = await workspace.request<AdminLegalHistoryResponse>(`/api/admin/users/${encodeURIComponent(target)}/legal`)
    if (!isCurrent()) return
    if (result.acceptances.some(record => record.userId !== target))
      throw new Error('The records do not match the selected account. Please reload them.')
    history.value = result
  } catch (cause) {
    if (isCurrent()) error.value = cause instanceof Error ? cause.message : 'Could not load legal acceptance records.'
  } finally {
    if (isCurrent()) loading.value = false
  }
}
watch([() => props.userId, () => props.actorId, () => workspace.sessionVersion, () => workspace.userId], load, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { ++epoch })
</script>

<template>
  <section class="legal-history" aria-labelledby="admin-legal-heading" :aria-busy="loading">
    <header class="legal-history-header">
      <h3 id="admin-legal-heading" class="legal-history-title">{{ t('Legal acceptance') }}</h3>
      <VButton variant="ghost" size="sm" :disabled="loading" @click="load">{{ t('Refresh') }}</VButton>
    </header>
    <p v-if="loading" class="legal-history-status" role="status">{{ t('Loading confirmations…') }}</p>
    <div v-else-if="error" class="legal-history-error">
      <p role="alert">{{ t(error) }}</p><VButton variant="soft" size="sm" @click="load">{{ t('Try again') }}</VButton>
    </div>
    <template v-else-if="history">
      <p v-if="!entries.length" class="legal-history-status">{{ t('No recorded confirmations.') }}</p>
      <ol v-else class="legal-records">
        <li v-for="entry in entries" :key="entry.id" class="legal-record">
          <div class="legal-record-header">
            <span class="legal-record-mode">{{ t(entry.modeLabel) }}</span>
            <time :datetime="entry.acceptedAt" class="legal-record-time">{{ entry.time }}</time>
          </div>
          <p class="legal-record-version">{{ t('Version') }} {{ entry.version }}</p>
          <dl class="legal-record-device">
            <div class="legal-record-field"><dt>{{ t('Reported device') }}</dt><dd>{{ entry.deviceLabel }}</dd></div>
            <div class="legal-record-field"><dt>{{ t('Request IP') }}</dt><dd>{{ entry.ipAddress || t('Not recorded') }}</dd></div>
            <div class="legal-record-field"><dt>{{ t('IP source') }}</dt><dd>{{ entry.ipSource || t('Unknown') }}</dd></div>
          </dl>
          <details class="legal-record-details">
            <summary class="legal-record-summary">{{ t('Record details') }}</summary>
            <dl class="legal-record-evidence">
              <div class="legal-record-field"><dt>{{ t('Content hash') }}</dt><dd><code>{{ entry.contentHash }}</code></dd></div>
              <div class="legal-record-field"><dt>{{ t('User-Agent') }}</dt><dd>{{ entry.userAgent || t('Not recorded') }}</dd></div>
              <div class="legal-record-field"><dt>{{ t('Confirmation statement') }}</dt><dd>{{ entry.statement }}</dd></div>
            </dl>
            <a :href="entry.snapshotUrl" target="_blank" rel="noopener noreferrer" class="legal-snapshot-link">{{ t('View this version') }}<span class="sr-only"> {{ t('(opens in a new tab)') }}</span></a>
          </details>
        </li>
      </ol>
      <p v-if="entries.length" class="legal-history-note">{{ t('Browser and device details are reported by the client, not verified identity. An IP address may represent a shared network or proxy.') }}</p>
      <p v-if="history.truncated" class="legal-history-note">{{ t('Showing the most recent confirmations.') }}</p>
    </template>
  </section>
</template>

<style scoped>
.legal-history { border-top: 1px solid var(--line); padding: 16px 22px 20px; }
.legal-history-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin-bottom: 8px; }
.legal-history-title { font-size: 13px; font-weight: 500; color: var(--ink); }
.legal-history-status { color: var(--ink-3); font-size: 12px; line-height: 1.6; padding: 10px 0 4px; }
.legal-history-error { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; color: var(--danger); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.legal-records { list-style: none; padding: 0; margin: 0; max-height: 440px; overflow-y: auto; }
.legal-record { padding: 14px 0; }
.legal-record + .legal-record { border-top: 1px solid var(--line); }
.legal-record-header { display: flex; flex-direction: column; align-items: flex-start; gap: 7px; }
.legal-record-mode { color: var(--ink-2); border: 1px solid var(--line-strong); border-radius: 5px; padding: 3px 6px; font-size: 10px; }
.legal-record-time { color: var(--ink-2); font-size: 12px; font-variant-numeric: tabular-nums; }
.legal-record-version { font-size: 11px; color: var(--ink-3); margin-top: 6px; overflow-wrap: anywhere; }
.legal-record-device { margin-top: 14px; }
.legal-record-field { display: grid; grid-template-columns: 90px minmax(0, 1fr); gap: 8px; font-size: 11px; line-height: 1.6; }
.legal-record-field + .legal-record-field { margin-top: 6px; }
.legal-record-field dt { color: var(--ink-3); }
.legal-record-field dd { margin: 0; color: var(--ink-2); overflow-wrap: anywhere; white-space: pre-wrap; }
.legal-record-field code { font-size: 10px; }
.legal-record-details { margin-top: 9px; }
.legal-record-summary { cursor: pointer; min-height: 36px; padding-block: 10px; font-size: 11px; color: var(--ink-2); }
.legal-record-evidence { padding: 6px 0 12px; }
.legal-snapshot-link { display: inline-block; padding-block: 7px; color: var(--ink-2); font-size: 11px; text-decoration: underline; text-underline-offset: 3px; }
.legal-history-note { color: var(--ink-3); font-size: 11px; line-height: 1.6; margin-top: 12px; }
@media (max-width: 400px) { .legal-history { padding-inline: 18px; } .legal-record-field { grid-template-columns: 80px minmax(0, 1fr); } }
</style>
