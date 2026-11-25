<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { computed } from 'vue'
import LegalDocument from '~/features/legal/LegalDocument.vue'
import VelaBrand from '~/shared/ui/VelaBrand.vue'
import VButton from '~/shared/ui/VButton.vue'
import { isLegalReleaseHash, legalArchiveDocument, LEGAL_LINKS } from '~/entities/legal/routes'
import type { LegalRelease } from '~/entities/legal/release'

definePageMeta({
  layout: 'marketing',
  key: route => route.path,
  validate: route => isLegalReleaseHash(route.params.hash),
})
const route = useRoute()
const hash = String(route.params.hash)
const documentId = computed(() => legalArchiveDocument(route.query.document))
const { data: release, error, status, refresh } = await useFetch<LegalRelease>(`/api/legal/releases/${encodeURIComponent(hash)}`, {
  key: `legal-release:${hash}`,
  retry: 0,
})
const document = computed(() => documentId.value && release.value ? release.value.documents[documentId.value] : null)
const missing = computed(() => documentId.value === null || error.value?.statusCode === 404 || (release.value && !document.value))
const unavailable = computed(() => Boolean(error.value) || (!release.value && status.value !== 'pending'))
const metadata = computed(() => release.value ? {
  version: release.value.version, status: release.value.status,
  effectiveAt: release.value.effectiveAt, contentHash: hash,
} : undefined)
const documents = computed(() => LEGAL_LINKS.map(link => ({
  id: link.id,
  title: release.value?.documents[link.id]?.title ?? link.title,
  path: `/legal/releases/${hash}?document=${link.id}`,
})))

useSeoMeta({ title: 'Legal archive — Vela', robots: 'noindex, nofollow' })
if (import.meta.server && (missing.value || unavailable.value)) {
  const event = useRequestEvent()
  if (event) setResponseStatus(event, missing.value ? 404 : 503)
}
</script>

<template>
  <LegalDocument v-if="!missing && !unavailable && document && metadata" :document="document" :release-metadata="metadata">
    <template #release-navigation>
      <nav id="release-documents" class="archive-documents" :aria-label="t('Documents in this version')">
        <p class="archive-label">{{ t('In this version') }}</p>
        <NuxtLink v-for="item in documents" :key="item.id" :to="item.path" class="archive-document" :aria-current="documentId === item.id ? 'page' : undefined">
          {{ item.title }}
        </NuxtLink>
      </nav>
    </template>
  </LegalDocument>
  <main v-else class="archive-state" :aria-busy="status === 'pending'">
    <NuxtLink to="/" :aria-label="t('Vela home')"><VelaBrand /></NuxtLink>
    <p v-if="status === 'pending'" class="archive-message" role="status">{{ t('Loading this version…') }}</p>
    <template v-else>
      <h1 class="archive-title">{{ missing ? t('Document not found') : t('This version is temporarily unavailable') }}</h1>
      <p class="archive-message">{{ missing ? t('Check the link or open the latest legal documents.') : t('We couldn’t load the saved documents. Please try again.') }}</p>
      <VButton v-if="!missing" variant="soft" @click="refresh()">{{ t('Try again') }}</VButton>
      <NuxtLink to="/legal" class="archive-current">{{ t('Latest legal documents') }}</NuxtLink>
    </template>
  </main>
</template>

<style scoped>
.archive-documents { display: flex; flex-wrap: wrap; gap: 4px 20px; margin-top: 28px; padding-block: 16px; border-block: 1px solid var(--line); scroll-margin-top: 24px; }
.archive-label { width: 100%; margin-bottom: 4px; color: var(--ink-3); font-size: 12px; }
.archive-document { display: inline-flex; align-items: center; min-height: 38px; color: var(--ink-2); font-size: 13px; line-height: 1.5; text-underline-offset: 4px; }
.archive-document:hover, .archive-document[aria-current="page"] { color: var(--ink); text-decoration: underline; }
.archive-state { min-height: 100dvh; max-width: 620px; margin-inline: auto; padding: 60px 24px; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 20px; }
.archive-title { margin-top: 12px; font-size: 28px; font-weight: 500; line-height: 1.25; letter-spacing: -.03em; }
.archive-message { color: var(--ink-2); font-size: 15px; line-height: 1.7; }
.archive-current { display: inline-flex; min-height: 44px; align-items: center; color: var(--ink-2); font-size: 13px; text-decoration: underline; text-underline-offset: 4px; }
@media print { .archive-documents { display: none; } }
</style>
