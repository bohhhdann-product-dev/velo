<script setup lang="ts">
import DisplayPreferences from '~/shared/preferences/DisplayPreferences.vue'
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import VelaBrand from '~/shared/ui/VelaBrand.vue'
import LegalLinks from './LegalLinks.vue'
import { LEGAL_DRAFT_NOTE, LEGAL_VERSION, type LegalDocumentData } from '~/entities/legal/documents'
import { LEGAL_LINKS } from '~/entities/legal/routes'

const props = defineProps<{
  document: LegalDocumentData
  releaseMetadata?: { version: string; status: 'draft' | 'published'; effectiveAt: string | null; contentHash: string }
}>()
const draft = computed(() => (props.releaseMetadata?.status ?? 'draft') === 'draft')
const version = computed(() => props.releaseMetadata?.version ?? LEGAL_VERSION)
const effectiveDate = computed(() => {
  const value = props.releaseMetadata?.effectiveAt
  if (!value) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC') : value
})
const statusNote = computed(() => !props.releaseMetadata ? LEGAL_DRAFT_NOTE : draft.value
  ? 'This is a saved draft for review. Acknowledging it does not make it an effective agreement or waive your statutory rights.'
  : 'This is the saved text of a published release. It may differ from the latest legal documents.')
function documentHref(href: string) {
  if (!/^(?:https?:\/\/|mailto:|\/(?!\/)|#)/i.test(href)) return undefined
  if (!props.releaseMetadata) return href
  const [path, fragment] = href.split('#', 2)
  const linked = LEGAL_LINKS.find(link => link.path === path)
  const base = `/legal/releases/${encodeURIComponent(props.releaseMetadata.contentHash)}`
  if (linked) return `${base}?document=${linked.id}${fragment ? `#${encodeURIComponent(fragment)}` : ''}`
  if (path === '/legal') return `${base}#release-documents`
  return href
}
useSeoMeta({
  title: () => `${props.document.title}${draft.value ? ' (draft)' : ''}${props.releaseMetadata ? ` · ${version.value}` : ''} — Vela`,
  description: () => props.document.summary,
  robots: 'noindex, nofollow',
})
</script>

<template>
  <div class="legal-page">
    <a href="#legal-content" class="legal-skip">{{ t('Skip to document') }}</a>
    <header class="legal-header">
      <NuxtLink to="/" class="public-wordmark" :aria-label="t('Vela home')"><VelaBrand /></NuxtLink>
      <NuxtLink to="/legal" class="legal-back">{{ releaseMetadata ? t('Latest legal documents') : t('All legal documents') }}</NuxtLink>
    <DisplayPreferences />
    </header>
    <main id="legal-content" class="legal-main" tabindex="-1">
      <div class="legal-intro">
        <p v-if="locale === 'uk'" class="legal-label">{{ t('The versioned legal text below is provided in English.') }}</p>
        <p class="legal-label">{{ releaseMetadata ? t('Legal archive') : t('Legal documents') }} · {{ draft ? t('Draft for review') : t('Published release') }}</p>
        <h1 class="legal-title">{{ document.title }}</h1>
        <p class="legal-summary">{{ document.summary }}</p>
        <aside class="legal-draft" :aria-label="draft ? t('Draft status') : t('Release status')">
          <strong class="legal-draft-title">{{ draft ? t('Draft — not yet in effect') : t('Published release') }}</strong>
          <p>{{ t(statusNote) }}</p>
          <span class="legal-version">{{ t('Version') }} {{ version }}</span>
          <span v-if="effectiveDate" class="legal-effective">{{ t('Effective date:') }} {{ effectiveDate }}</span>
          <span v-else-if="releaseMetadata && !draft" class="legal-effective">{{ t('Effective date not recorded.') }}</span>
        </aside>
        <slot name="release-navigation" />
      </div>
      <div class="legal-body">
        <aside class="legal-toc-desktop">
          <nav class="legal-toc" :aria-label="t('On this page')">
            <p class="legal-toc-label">{{ t('On this page') }}</p>
            <a v-for="section in document.sections" :key="section.id" :href="`#${section.id}`" class="legal-toc-link">{{ section.title }}</a>
          </nav>
        </aside>
        <details class="legal-toc-mobile">
          <summary class="legal-toc-summary">{{ t('On this page') }}</summary>
          <nav class="legal-toc" :aria-label="t('Document sections')">
            <a v-for="section in document.sections" :key="section.id" :href="`#${section.id}`" class="legal-toc-link">{{ section.title }}</a>
          </nav>
        </details>
        <article lang="en" class="legal-article" :aria-label="document.title">
          <section v-for="section in document.sections" :id="section.id" :key="section.id" class="legal-section" :aria-labelledby="`${section.id}-heading`" tabindex="-1">
            <h2 :id="`${section.id}-heading`" class="legal-section-title">{{ section.title }}</h2>
            <p v-for="(paragraph, index) in section.paragraphs" :key="index" class="legal-paragraph">{{ paragraph }}</p>
            <ul v-if="section.bullets?.length" class="legal-bullets">
              <li v-for="(bullet, index) in section.bullets" :key="index">{{ bullet }}</li>
            </ul>
            <div v-if="section.table" class="legal-table-wrap" role="region" :aria-label="`${section.title} table`" tabindex="0">
              <table class="legal-table">
                <thead><tr><th v-for="(heading, index) in section.table.headers" :key="index" scope="col">{{ heading }}</th></tr></thead>
                <tbody><tr v-for="(row, index) in section.table.rows" :key="index"><td v-for="(cell, column) in row" :key="column">{{ cell }}</td></tr></tbody>
              </table>
            </div>
            <ul v-if="section.links?.length" class="legal-related">
              <li v-for="link in section.links" :key="link.href"><a :href="documentHref(link.href)" class="legal-text-link">{{ link.label }}</a></li>
            </ul>
          </section>
        </article>
      </div>
    </main>
    <footer class="legal-footer"><NuxtLink v-if="releaseMetadata" to="/legal" class="legal-back">{{ t('Latest legal documents') }}</NuxtLink><LegalLinks v-else /><NuxtLink to="/" class="legal-back">{{ t('Back to Vela') }}</NuxtLink></footer>
  </div>
</template>

<style scoped>
.legal-page { width: min(1180px, calc(100% - 96px)); margin-inline: auto; padding-bottom: 36px; }
.legal-header { display: flex; align-items: center; justify-content: space-between; gap: 24px; min-height: 96px; border-bottom: 1px solid var(--line); }
.legal-back { display: inline-flex; align-items: center; min-height: 44px; color: var(--ink-2); font-size: 13px; text-underline-offset: 5px; margin-left: auto; }
.legal-back:hover { color: var(--ink); text-decoration: underline; }
.legal-main { padding-top: 64px; }
.legal-intro { max-width: 72ch; margin-left: 252px; }
.legal-label { color: var(--ink-2); font-size: 13px; margin-bottom: 16px; }
.legal-title { font-size: clamp(32px, 4vw, 48px); font-weight: 600; line-height: 1.12; letter-spacing: -0.035em; text-wrap: balance; }
.legal-summary { margin-top: 20px; color: var(--ink-2); font-size: 17px; line-height: 1.65; }
.legal-draft { margin-top: 32px; padding: 20px 22px; border: 1px solid var(--line-strong); border-left: 3px solid var(--edge-output); border-radius: 8px; background: var(--surface); font-size: 14px; line-height: 1.7; }
.legal-draft-title { display: block; margin-bottom: 8px; font-weight: 600; }
.legal-draft p { color: var(--ink-2); }
.legal-version { display: block; margin-top: 14px; color: var(--ink-3); font-size: 12px; overflow-wrap: anywhere; }
.legal-effective { display: block; margin-top: 5px; color: var(--ink-2); font-size: 12px; }
.legal-body { display: grid; grid-template-columns: 204px minmax(0, 1fr); gap: 48px; align-items: start; margin-top: 48px; }
.legal-toc-desktop { position: sticky; top: 28px; max-height: calc(100dvh - 56px); overflow-y: auto; }
.legal-toc { display: flex; flex-direction: column; align-items: stretch; }
.legal-toc-label { font-size: 12px; color: var(--ink-3); padding-bottom: 12px; }
.legal-toc-link { padding-block: 8px; color: var(--ink-2); font-size: 13px; line-height: 1.55; text-underline-offset: 4px; }
.legal-toc-link:hover { color: var(--ink); text-decoration: underline; }
.legal-toc-mobile { display: none; }
.legal-article { max-width: 72ch; min-width: 0; font-size: 15px; line-height: 1.8; overflow-wrap: anywhere; }
.legal-section { padding-bottom: 40px; scroll-margin-top: 28px !important; }
.legal-section + .legal-section { border-top: 1px solid var(--line); padding-top: 32px; }
.legal-section-title { color: var(--ink); font-size: 21px; font-weight: 600; line-height: 1.4; margin-bottom: 18px; }
.legal-paragraph { margin-top: 14px; color: var(--ink-2); }
.legal-bullets { list-style: disc; padding-left: 22px; margin-top: 18px; color: var(--ink-2); }
.legal-bullets li + li { margin-top: 10px; }
.legal-table-wrap { max-width: 100%; overflow-x: auto; margin-top: 22px; border: 1px solid var(--line-strong); border-radius: 6px; }
.legal-table { width: 100%; border-collapse: collapse; font-size: 13px; line-height: 1.65; text-align: left; }
.legal-table th { padding: 12px 14px; background: var(--surface); font-weight: 600; border-bottom: 1px solid var(--line-strong); }
.legal-table td { min-width: 150px; padding: 14px; color: var(--ink-2); vertical-align: top; }
.legal-table tr + tr td { border-top: 1px solid var(--line); }
.legal-related { list-style: none; padding: 0; margin-top: 18px; }
.legal-related li + li { margin-top: 8px; }
.legal-text-link { color: var(--ink); text-decoration: underline; text-underline-offset: 4px; }
.legal-text-link:hover { color: var(--accent); }
.legal-footer { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: 20px 32px; margin-top: 40px; padding-top: 24px; border-top: 1px solid var(--line); }
.legal-skip { position: fixed; top: 12px; left: 18px; z-index: 100; padding: 12px 20px; border-radius: 6px; background: var(--ink); color: var(--canvas); transform: translateY(-160%); }
.legal-skip:focus { transform: none; }
@media (max-width: 900px) {
  .legal-page { width: calc(100% - 48px); }
  .legal-intro { margin-left: 0; }
  .legal-body { display: block; margin-top: 28px; }
  .legal-toc-desktop { display: none; }
  .legal-toc-mobile { display: block; max-width: 72ch; margin-bottom: 36px; border-block: 1px solid var(--line); }
  .legal-toc-mobile .legal-toc { padding-bottom: 16px; }
  .legal-toc-summary { padding-block: 16px; min-height: 48px; cursor: pointer; font-size: 14px; }
  .legal-toc-link { padding-block: 11px; }
}
@media (max-width: 540px) {
  .legal-page { width: calc(100% - 36px); }
  .legal-header { min-height: 76px; gap: 8px 12px; flex-wrap: wrap; padding-block: 12px; }
  .legal-header :deep(.display-preferences) { margin-left: auto; }
  .legal-back { order: 1; flex-basis: 100%; min-height: 32px; margin-left: 0; }
  .legal-main { padding-top: 36px; }
  .legal-draft { padding: 18px; }
  .legal-footer { margin-top: 12px; }
}
@media print {
  .legal-page { width: 100%; color: #111; background: #fff; }
  .legal-header, .legal-footer, .legal-toc-desktop, .legal-toc-mobile, .legal-skip { display: none; }
  .legal-main { padding: 0; }
  .legal-intro { margin-left: 0; max-width: none; }
  .legal-body { display: block; margin-top: 28px; }
  .legal-article { max-width: none; font-size: 11pt; }
  .legal-title, .legal-section-title, .legal-label, .legal-paragraph, .legal-summary, .legal-bullets, .legal-version, .legal-draft p, .legal-table td, .legal-text-link { color: #111; }
  .legal-draft, .legal-table th { background: #fff; border-color: #aaa; }
  .legal-section-title { break-after: avoid; }
  .legal-section { padding-bottom: 20px; }
  .legal-table-wrap { overflow: visible; }
  .legal-table td { min-width: 0; }
  .legal-table tr { break-inside: avoid; }
}
</style>
