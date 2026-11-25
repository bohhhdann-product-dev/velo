<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import { ArrowUpRight } from 'lucide-vue-next'
import type { LegalAcceptanceStatus } from '~/entities/legal/acceptance'
import { LEGAL_LINKS } from '~/entities/legal/routes'
import { useWorkspaceStore } from '~/stores/workspace'
import VButton from '~/shared/ui/VButton.vue'
import VelaBrand from '~/shared/ui/VelaBrand.vue'
import { createLegalAcceptanceClient } from './legalAcceptanceClient'

const props = defineProps<{ status: LegalAcceptanceStatus; notice?: string }>()
const emit = defineEmits<{ accepted: []; stale: [] }>()
const workspace = useWorkspaceStore()
const checked = shallowRef(false)
const title = useTemplateRef<HTMLHeadingElement>('title')
const client = createLegalAcceptanceClient(workspace.request, () => workspace.sessionVersion)
const { pending, error } = client
const draft = computed(() => props.status.release.status === 'draft')
const documents = computed(() => props.status.release.documents.filter(document =>
  LEGAL_LINKS.some(link => link.path === document.path),
))
const snapshotUrl = computed(() => `/legal/releases/${encodeURIComponent(props.status.release.contentHash)}`)

// The gate replaces an async loading or sign-in screen. Move focus to the new
// step so keyboard and screen-reader users know what is required next.
onMounted(() => title.value?.focus())

watch([() => props.status.release.contentHash, () => workspace.sessionVersion], () => {
  checked.value = false
  client.clear()
}, { flush: 'sync' })
onBeforeUnmount(client.clear)

async function submit() {
  const result = await client.submit(props.status, checked.value)
  if (result === 'accepted') emit('accepted')
  if (result === 'stale') {
    checked.value = false
    emit('stale')
  }
}
</script>

<template>
  <section class="acceptance-card" aria-labelledby="acceptance-title">
    <VelaBrand class="acceptance-brand" />
    <header class="acceptance-header">
      <p class="acceptance-status">{{ draft ? t('Draft policies · not in effect') : t('Vela policies') }}</p>
      <h1 id="acceptance-title" ref="title" tabindex="-1" class="acceptance-title">{{ draft ? t('Review the draft policies') : t('Before you open your studio') }}</h1>
      <p class="acceptance-intro">{{ draft
        ? t('These documents are a preview for local testing. Acknowledging them does not make them binding terms or waive your statutory rights.')
        : t('Please review the documents below before continuing to Vela.') }}</p>
    </header>

    <p v-if="notice" class="acceptance-notice" role="status">{{ t(notice) }}</p>
    <nav class="acceptance-documents" :aria-label="t('Documents to review')">
      <a v-for="document in documents" :key="document.id" :href="`${snapshotUrl}?document=${encodeURIComponent(document.id)}`" target="_blank" rel="noopener noreferrer" class="acceptance-document">
        <span>{{ t(document.title) }}</span><ArrowUpRight class="size-4" aria-hidden="true" /><span class="sr-only"> {{ t('(opens in a new tab)') }}</span>
      </a>
    </nav>
    <p v-if="locale === 'uk'" class="acceptance-intro">{{ t('The legal documents and confirmation statement are provided in English.') }}</p>
    <div class="acceptance-version">
      <span>{{ t('Version') }} {{ status.release.version }}</span>
      <a :href="snapshotUrl" target="_blank" rel="noopener noreferrer" class="acceptance-snapshot">{{ t('View this version') }}<span class="sr-only"> {{ t('(opens in a new tab)') }}</span></a>
    </div>

    <form class="acceptance-form" @submit.prevent="submit">
      <label class="acceptance-checkbox">
        <input v-model="checked" type="checkbox" :disabled="pending" aria-describedby="acceptance-recording" />
        <span lang="en">{{ status.release.statement }}</span>
      </label>
      <p id="acceptance-recording" class="acceptance-recording">{{ t('We record your account, confirmation time, document version, request IP address and reported browser/device information.') }}</p>
      <p v-if="error" class="acceptance-error" role="alert">{{ t(error) }}</p>
      <VButton type="submit" variant="primary" size="lg" class="acceptance-continue" :disabled="!checked || pending" :aria-busy="pending">
        {{ pending ? t('Saving…') : draft ? t('Acknowledge draft and continue') : t('Accept and continue') }}
      </VButton>
    </form>
  </section>
</template>

<style scoped>
.acceptance-card { width: min(100%, 520px); color: var(--ink); }
.acceptance-brand { margin-bottom: 32px; }
.acceptance-header { margin-bottom: 26px; }
.acceptance-status { margin-bottom: 10px; color: var(--ink-3); font-size: 12px; }
.acceptance-title { font-size: clamp(25px, 4vw, 30px); font-weight: 500; line-height: 1.2; letter-spacing: -.035em; }
.acceptance-intro { margin-top: 14px; color: var(--ink-2); font-size: 14px; line-height: 1.7; }
.acceptance-notice { margin-bottom: 18px; padding: 12px 14px; border: 1px solid var(--line-strong); border-radius: 8px; color: var(--ink-2); font-size: 13px; line-height: 1.6; }
.acceptance-documents { border-block: 1px solid var(--line); }
.acceptance-document { min-height: 47px; display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 12px 0; color: var(--ink-2); font-size: 14px; }
.acceptance-document + .acceptance-document { border-top: 1px solid var(--line); }
.acceptance-document:hover { color: var(--ink); }
.acceptance-document svg { flex-shrink: 0; color: var(--ink-3); }
.acceptance-version { display: flex; flex-wrap: wrap; gap: 8px 16px; justify-content: space-between; margin-top: 12px; color: var(--ink-3); font-size: 11px; line-height: 1.6; overflow-wrap: anywhere; }
.acceptance-snapshot { text-decoration: underline; text-underline-offset: 3px; }
.acceptance-form { margin-top: 28px; }
.acceptance-checkbox { display: flex; gap: 12px; align-items: flex-start; font-size: 14px; line-height: 1.65; cursor: pointer; }
.acceptance-checkbox input { width: 17px; height: 17px; margin-top: 3px; flex-shrink: 0; accent-color: var(--accent); }
.acceptance-recording { margin: 12px 0 0 29px; color: var(--ink-3); font-size: 12px; line-height: 1.6; }
.acceptance-error { color: var(--danger); font-size: 13px; line-height: 1.6; margin-top: 16px; }
.acceptance-continue { width: 100%; margin-top: 24px; white-space: normal; height: auto; min-height: 44px; padding-block: 11px; }
@media (max-width: 540px) { .acceptance-brand { margin-bottom: 24px; } .acceptance-header { margin-bottom: 22px; } }
</style>
