<script setup lang="ts">
import DisplayPreferences from '~/shared/preferences/DisplayPreferences.vue'
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import VelaBrand from '~/shared/ui/VelaBrand.vue'
import LegalLinks from '~/features/legal/LegalLinks.vue'
import { LEGAL_LINKS } from '~/entities/legal/routes'
import { LEGAL_DRAFT_NOTE, LEGAL_VERSION } from '~/entities/legal/documents'
definePageMeta({ layout: 'marketing' })
useSeoMeta({ title: 'Legal documents (draft) — Vela', description: 'Vela legal documents, prepared for review.', robots: 'noindex, nofollow' })
</script>

<template>
  <div class="legal-hub">
    <header class="hub-header"><NuxtLink to="/" class="public-wordmark" :aria-label="t('Vela home')"><VelaBrand /></NuxtLink><NuxtLink to="/" class="hub-back">{{ t('Back to Vela') }}</NuxtLink><DisplayPreferences />
    </header>
    <main class="hub-main">
      <p class="hub-label">{{ t('Draft for review') }}</p>
      <h1 class="hub-title">{{ t('Legal documents') }}</h1>
      <aside class="hub-draft" :aria-label="t('Draft status')"><strong>{{ t('Not yet in effect') }}</strong><p>{{ LEGAL_DRAFT_NOTE }}</p><span class="hub-version">{{ t('Version') }} {{ LEGAL_VERSION }}</span></aside>
      <nav class="hub-documents" :aria-label="t('Choose a legal document')">
        <NuxtLink v-for="link in LEGAL_LINKS" :key="link.id" :to="link.path" class="hub-document">
          <div><h2 class="hub-document-title">{{ t(link.title) }}</h2><p class="hub-document-summary">{{ t(link.summary) }}</p></div><span class="hub-arrow" aria-hidden="true">↗</span>
        </NuxtLink>
      </nav>
    </main>
    <footer class="hub-footer"><LegalLinks /></footer>
  </div>
</template>

<style scoped>
.legal-hub { width: min(1000px, calc(100% - 96px)); margin-inline: auto; padding-bottom: 36px; }
.hub-header { display: flex; align-items: center; justify-content: space-between; gap: 24px; min-height: 96px; border-bottom: 1px solid var(--line); }
.hub-back { display: inline-flex; align-items: center; min-height: 44px; color: var(--ink-2); font-size: 13px; margin-left: auto; }
.hub-back:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 5px; }
.hub-main { max-width: 72ch; margin-inline: auto; padding-block: 64px; }
.hub-label { margin-bottom: 14px; color: var(--ink-2); font-size: 13px; }
.hub-title { font-size: clamp(32px, 5vw, 48px); font-weight: 600; line-height: 1.12; letter-spacing: -0.035em; }
.hub-draft { margin-top: 28px; padding: 20px 22px; border: 1px solid var(--line-strong); border-left: 3px solid var(--edge-output); border-radius: 8px; background: var(--surface); font-size: 14px; line-height: 1.7; }
.hub-draft strong { font-weight: 600; }
.hub-draft p { margin-top: 8px; color: var(--ink-2); }
.hub-version { display: block; margin-top: 14px; font-size: 12px; color: var(--ink-3); overflow-wrap: anywhere; }
.hub-documents { margin-top: 36px; border-top: 1px solid var(--line); }
.hub-document { display: flex; align-items: center; justify-content: space-between; gap: 24px; padding: 24px 4px; border-bottom: 1px solid var(--line); }
.hub-document-title { font-size: 18px; line-height: 1.4; font-weight: 500; }
.hub-document-summary { margin-top: 8px; color: var(--ink-2); font-size: 14px; line-height: 1.65; }
.hub-arrow { color: var(--ink-2); font-size: 23px; }
.hub-document:hover .hub-document-title { text-decoration: underline; text-underline-offset: 5px; }
.hub-document:hover .hub-arrow { color: var(--accent); }
.hub-footer { padding-top: 24px; border-top: 1px solid var(--line); }
@media (max-width: 900px) { .legal-hub { width: calc(100% - 48px); } }
@media (max-width: 540px) { .legal-hub { width: calc(100% - 36px); } .hub-header { min-height: 76px; } .hub-main { padding-block: 36px; } .hub-draft { padding: 18px; } }
@media print { .legal-hub { width: 100%; color: #111; background: #fff; } .hub-header, .hub-footer { display: none; } .hub-main { padding: 0; } .hub-label, .hub-draft p, .hub-version, .hub-document-summary { color: #111; } .hub-draft { background: #fff; } }
@media (max-width: 540px) { .hub-header { flex-wrap: wrap; padding-block: 12px; gap: 8px 12px; } .hub-header :deep(.display-preferences) { margin-left: auto; } .hub-back { order: 1; flex-basis: 100%; min-height: 32px; margin-left: 0; } }
</style>
