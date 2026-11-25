<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { Search, X, ArrowUpRight } from 'lucide-vue-next'
import { HELP_ARTICLES } from '~/entities/help/articles'
import { searchHelp } from '~/entities/help/navigation'
const query = shallowRef('')
const active = computed(() => Boolean(query.value.trim()))
const results = computed(() => {
  const matches = searchHelp(query.value)
  const words = query.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  if (locale.value !== 'uk' || !words.length) return matches
  const translated = HELP_ARTICLES.filter(article => words.every(word =>
    `${t(article.title)} ${t(article.summary)}`.toLocaleLowerCase().includes(word),
  )).map(article => ({ href: `/help/${article.slug}`, title: article.title, context: article.category, excerpt: article.summary }))
  return [...translated, ...matches.filter(match => !translated.some(item => item.href === match.href))]
})
const input = useTemplateRef<HTMLInputElement>('search')
function clear() { query.value = ''; input.value?.focus() }
</script>

<template>
  <section class="help-search" :aria-label="t('Search documentation')">
    <label for="help-search-input" class="search-label">{{ t('Find an answer') }}</label>
    <div class="search-field">
      <Search :size="19" aria-hidden="true" />
      <input id="help-search-input" ref="search" v-model="query" type="search" maxlength="120" autocomplete="off" :placeholder="t('Search API, MCP, tokens, errors…')" aria-controls="help-search-results" @keydown.esc="clear" />
      <button v-if="query" type="button" class="search-clear" :aria-label="t('Clear search')" @click="clear"><X :size="17" aria-hidden="true" /></button>
    </div>
    <div id="help-search-results" class="search-results">
      <p v-if="active" class="search-status" role="status">{{ results.length ? t(results.length === 1 ? '{count} article found' : '{count} articles found', { count: results.length }) : t('No matching articles. Try “authentication”, “MCP” or an error code.') }}</p>
      <ul v-if="active && results.length" class="search-list">
        <li v-for="result in results" :key="result.href"><NuxtLink :to="result.href" class="search-result"><div><span class="search-context">{{ t(result.context) }}</span><strong>{{ t(result.title) }}</strong><p>{{ t(result.excerpt) }}</p></div><ArrowUpRight :size="17" aria-hidden="true" /></NuxtLink></li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.help-search { margin-block: 32px 40px; max-width: 760px; }
.search-label { display: block; font-size: 13px; margin-bottom: 10px; color: var(--ink-2); }
.search-field { display: flex; align-items: center; gap: 12px; min-height: 54px; padding: 0 14px; border: 1px solid var(--line-strong); border-radius: var(--radius-control); background: var(--surface); color: var(--ink-3); }
.search-field:focus-within { border-color: var(--edge-output); outline: 1px solid var(--edge-output); }
.search-field input { min-width: 0; width: 100%; height: 52px; outline: none; color: var(--ink); font-size: 14px; background: transparent; }
.search-field input::placeholder { color: var(--ink-3); }
.search-field input::-webkit-search-cancel-button { display: none; }
.search-clear { display: grid; place-items: center; width: 44px; min-width: 44px; height: 44px; color: var(--ink-2); }
.search-clear:hover { color: var(--ink); }
.search-status { color: var(--ink-2); font-size: 13px; margin-top: 18px; line-height: 1.7; }
.search-list { margin-top: 12px; border-top: 1px solid var(--line); }
.search-result { display: flex; align-items: flex-start; gap: 20px; justify-content: space-between; padding: 20px 0; border-bottom: 1px solid var(--line); }
.search-result > div { min-width: 0; }
.search-result svg { flex-shrink: 0; margin-top: 22px; color: var(--ink-3); }
.search-context { display: block; color: var(--ink-3); font-size: 12px; margin-bottom: 5px; }
.search-result strong { font-size: 16px; font-weight: 500; }
.search-result p { font-size: 13px; color: var(--ink-2); margin-top: 7px; line-height: 1.65; overflow-wrap: anywhere; }
.search-result:hover strong { text-decoration: underline; text-underline-offset: 4px; }
</style>
