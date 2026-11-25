<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { ArrowLeft, ArrowRight, Link as LinkIcon } from 'lucide-vue-next'
import HelpCode from './HelpCode.vue'
import { HELP_ARTICLES } from '~/entities/help/articles'
import type { HelpArticle } from '~/entities/help/types'
const props = defineProps<{ article: HelpArticle }>()
const position = computed(() => HELP_ARTICLES.findIndex(article => article.slug === props.article.slug))
const previous = computed(() => HELP_ARTICLES[position.value - 1])
const next = computed(() => HELP_ARTICLES[position.value + 1])
</script>

<template>
  <article class="help-article" :lang="locale">
    <header class="article-header">
      <p class="article-category">{{ t(article.category) }}</p>
      <h1 class="article-title">{{ t(article.title) }}</h1>
      <p class="article-summary">{{ t(article.summary) }}</p>
      <p class="article-updated">{{ t('Developer preview · Updated') }} <time :datetime="article.updated">{{ article.updated }}</time></p>
    </header>
    <div class="article-grid">
      <nav class="article-toc" :aria-label="t('On this page')"><p>{{ t('On this page') }}</p><a v-for="section in article.sections" :key="section.id" :href="`#${section.id}`">{{ t(section.title) }}</a></nav>
      <div class="article-body">
        <section v-for="section in article.sections" :id="section.id" :key="section.id" class="article-section" :aria-labelledby="`heading-${section.id}`">
          <h2 :id="`heading-${section.id}`" class="article-heading"><a :href="`#${section.id}`">{{ t(section.title) }}<LinkIcon :size="14" aria-hidden="true" /></a></h2>
          <template v-for="(block, index) in section.blocks" :key="index">
            <p v-if="block.type === 'paragraph'" class="article-paragraph">{{ t(block.text) }}</p>
            <component :is="block.ordered ? 'ol' : 'ul'" v-else-if="block.type === 'list'" class="article-list" :class="{ ordered: block.ordered }"><li v-for="(item, itemIndex) in block.items" :key="itemIndex">{{ t(item) }}</li></component>
            <HelpCode v-else-if="block.type === 'code'" :label="t(block.label)" :language="block.language" :value="block.value" />
            <div v-else-if="block.type === 'table'" class="article-table-wrap" role="region" :aria-label="t(section.title)" tabindex="0"><table class="article-table"><thead><tr><th v-for="(column, columnIndex) in block.columns" :key="columnIndex" scope="col">{{ t(column) }}</th></tr></thead><tbody><tr v-for="(row, rowIndex) in block.rows" :key="rowIndex"><td v-for="(cell, cellIndex) in row" :key="cellIndex">{{ t(cell) }}</td></tr></tbody></table></div>
            <aside v-else-if="block.type === 'note'" class="article-note"><strong>{{ t(block.title) }}</strong><p>{{ t(block.text) }}</p></aside>
            <ul v-else-if="block.type === 'links'" class="article-links"><li v-for="link in block.items" :key="link.href"><NuxtLink v-if="link.href.startsWith('/')" :to="link.href">{{ t(link.label) }} <ArrowRight :size="14" aria-hidden="true" /></NuxtLink><a v-else :href="link.href" rel="noreferrer">{{ t(link.label) }} <ArrowRight :size="14" aria-hidden="true" /></a></li></ul>
          </template>
        </section>
        <nav class="article-pagination" :aria-label="t('More documentation')">
          <NuxtLink v-if="previous" :to="`/help/${previous.slug}`"><small><ArrowLeft :size="13" aria-hidden="true" /> {{ t('Previous') }}</small>{{ t(previous.title) }}</NuxtLink>
          <NuxtLink v-if="next" :to="`/help/${next.slug}`" class="article-next"><small>{{ t('Next') }} <ArrowRight :size="13" aria-hidden="true" /></small>{{ t(next.title) }}</NuxtLink>
        </nav>
      </div>
    </div>
  </article>
</template>

<style scoped>
.article-header { max-width: 760px; padding-bottom: 32px; overflow-wrap: anywhere; }
.article-category { color: var(--ink-3); font-size: 13px; margin-bottom: 14px; }
.article-title { font-size: clamp(30px, 3.4vw, 42px); line-height: 1.15; letter-spacing: -.035em; font-weight: 600; text-wrap: balance; }
.article-summary { margin-top: 18px; max-width: 62ch; color: var(--ink-2); font-size: 16px; line-height: 1.75; }
.article-updated { margin-top: 22px; color: var(--ink-3); font-size: 12px; }
.article-grid { display: grid; grid-template-columns: minmax(0, 1fr) 158px; gap: 40px; align-items: start; }
.article-toc { grid-column: 2; grid-row: 1; position: sticky; top: 32px; border-left: 1px solid var(--line); padding-left: 18px; font-size: 12px; }
.article-toc p { color: var(--ink-2); margin-bottom: 12px; }
.article-toc a { display: block; padding-block: 8px; color: var(--ink-3); line-height: 1.6; }
.article-toc a:hover { color: var(--ink); }
.article-body { min-width: 0; grid-column: 1; grid-row: 1; }
.article-section { border-top: 1px solid var(--line); padding-block: 30px 36px; scroll-margin-top: 24px; }
.article-heading { font-size: 21px; font-weight: 500; letter-spacing: -.02em; line-height: 1.4; margin-bottom: 20px; overflow-wrap: anywhere; }
.article-heading a { display: inline-flex; align-items: center; gap: 10px; }
.article-heading svg { opacity: 0; color: var(--ink-3); flex-shrink: 0; }
.article-heading a:hover svg, .article-heading a:focus-visible svg { opacity: 1; }
.article-section > :not(:last-child) { margin-bottom: 20px; }
.article-paragraph, .article-list { font-size: 14px; line-height: 1.85; color: var(--ink-2); overflow-wrap: anywhere; }
.article-list { list-style: disc; padding-left: 21px; }
.article-list.ordered { list-style: decimal; }
.article-list li + li { margin-top: 10px; }
.article-list li::marker { color: var(--ink-3); }
.article-table-wrap { overflow-x: auto; max-width: 100%; border: 1px solid var(--line-strong); border-radius: var(--radius-control); }
.article-table { width: 100%; text-align: left; font-size: 12px; line-height: 1.7; border-collapse: collapse; }
.article-table th { color: var(--ink-2); font-weight: 500; background: var(--surface); padding: 12px 14px; }
.article-table td { min-width: 130px; max-width: 420px; padding: 14px; border-top: 1px solid var(--line); color: var(--ink-2); overflow-wrap: anywhere; }
.article-table td:first-child { color: var(--ink); }
.article-note { border-left: 2px solid var(--edge-output); padding: 14px 18px; background: var(--surface); border-radius: 0 6px 6px 0; font-size: 13px; line-height: 1.75; overflow-wrap: anywhere; }
.article-note strong { font-weight: 500; }
.article-note p { margin-top: 6px; color: var(--ink-2); overflow-wrap: anywhere; }
.article-links a { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; max-width: 100%; overflow-wrap: anywhere; font-size: 14px; color: var(--ink); text-decoration: underline; text-underline-offset: 5px; }
.article-links svg { flex-shrink: 0; }
.article-links a:hover { color: var(--accent); }
.article-pagination { display: flex; gap: 24px; justify-content: space-between; border-top: 1px solid var(--line); padding-top: 24px; }
.article-pagination a { min-width: 0; max-width: 48%; overflow-wrap: anywhere; font-size: 14px; line-height: 1.6; padding-block: 8px; }
.article-pagination a:hover { color: var(--accent); }
.article-pagination small { display: flex; align-items: center; gap: 7px; color: var(--ink-3); margin-bottom: 6px; font-size: 12px; }
.article-next { margin-left: auto; text-align: right; }
.article-next small { justify-content: flex-end; }
@media (max-width: 1200px) { .article-grid { display: flex; flex-direction: column; gap: 24px; } .article-toc { position: static; border-left: none; padding: 0; width: 100%; } .article-toc a { display: inline-block; margin-right: 20px; padding-block: 10px; } .article-toc p { margin-bottom: 4px; } .article-body { width: 100%; } }
@media (max-width: 480px) { .article-pagination { flex-direction: column; gap: 12px; } .article-pagination a { max-width: 100%; } }
@media print { .article-toc, .article-pagination { display: none; } .article-grid { display: block; } .article-table-wrap { overflow: visible; } .article-section { break-inside: auto; } }
</style>
