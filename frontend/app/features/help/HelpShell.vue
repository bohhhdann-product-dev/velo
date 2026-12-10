<script setup lang="ts">
import DisplayPreferences from '~/shared/preferences/DisplayPreferences.vue'
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { ArrowUpRight, ChevronDown, BookOpen } from 'lucide-vue-next'
import VelaBrand from '~/shared/ui/VelaBrand.vue'
import { HELP_ARTICLES } from '~/entities/help/articles'

const route = useRoute()
const navigationOpen = shallowRef(false)
const groups = ['Start here', 'API', 'MCP', 'Support'] as const
const navigation = groups.map(label => ({ label, articles: HELP_ARTICLES.filter(article => article.category === label) }))
watch(() => route.path, () => { navigationOpen.value = false })
</script>

<template>
  <div class="help-shell">
    <a class="help-skip" href="#help-main">{{ t('Skip to content') }}</a>
    <header class="help-header">
      <div class="help-header-inner">
        <NuxtLink to="/" class="public-wordmark" :aria-label="t('Vela home')"><VelaBrand /></NuxtLink>
        <span class="help-divider" aria-hidden="true">/</span>
        <NuxtLink to="/help" class="help-home">{{ t('Help center') }}</NuxtLink>
        <NuxtLink to="/studio" class="help-studio">{{ t('Open studio') }} <ArrowUpRight :size="16" aria-hidden="true" /></NuxtLink>
        <DisplayPreferences class="help-preferences" />
      </div>
    </header>
    <div class="help-grid">
      <aside class="help-sidebar">
        <button type="button" class="help-menu" :aria-expanded="navigationOpen" aria-controls="help-navigation" @click="navigationOpen = !navigationOpen">
          <BookOpen :size="17" aria-hidden="true" /> {{ t('Browse documentation') }} <ChevronDown :size="16" aria-hidden="true" :class="{ rotated: navigationOpen }" />
        </button>
        <nav id="help-navigation" class="help-navigation" :class="{ 'is-open': navigationOpen }" :aria-label="t('Help center navigation')">
          <NuxtLink to="/help" class="help-nav-overview" :aria-current="route.path === '/help' ? 'page' : undefined">{{ t('Overview') }}</NuxtLink>
          <div v-for="group in navigation" :key="group.label" class="help-nav-group">
            <p class="help-nav-label">{{ t(group.label) }}</p>
            <NuxtLink v-for="article in group.articles" :key="article.slug" :to="`/help/${article.slug}`" class="help-nav-link" :aria-current="route.path === `/help/${article.slug}` ? 'page' : undefined">{{ t(article.title) }}</NuxtLink>
          </div>
          <div class="help-local-note"><span>{{ t('Developer preview') }}</span><p>{{ t('The API runs locally. Read and quote operations are available; generation through the API is not yet enabled.') }}</p></div>
        </nav>
      </aside>
      <main id="help-main" class="help-main" tabindex="-1"><slot /></main>
    </div>
    <footer class="help-footer"><span>{{ t('Vela documentation') }}</span><NuxtLink to="/legal">{{ t('Legal documents') }}</NuxtLink><NuxtLink to="/help/troubleshooting">{{ t('Troubleshooting') }}</NuxtLink></footer>
  </div>
</template>

<style scoped>
.help-shell { min-height: 100dvh; }
.help-skip { position: fixed; top: 12px; left: 20px; transform: translateY(-160%); z-index: 60; padding: 12px 20px; background: var(--ink); color: var(--canvas); border-radius: var(--radius-control); }
.help-skip:focus { transform: none; }
.help-header { border-bottom: 1px solid var(--line); background: var(--canvas); }
.help-header-inner { width: min(1320px, calc(100% - 80px)); margin-inline: auto; display: flex; align-items: center; gap: 22px; min-height: 88px; }
.help-divider { color: var(--line-strong); font-size: 24px; font-weight: 300; }
.help-home { color: var(--ink-2); font-size: 14px; padding-block: 14px; }
.help-home:hover, .help-studio:hover { color: var(--ink); }
.help-studio { margin-left: auto; display: inline-flex; align-items: center; gap: 10px; min-height: 44px; color: var(--ink-2); font-size: 13px; }
.help-grid { width: min(1320px, calc(100% - 80px)); margin: 0 auto; display: grid; grid-template-columns: 210px minmax(0, 1fr); gap: 64px; }
.help-sidebar { padding-block: 40px; }
.help-navigation { position: sticky; top: 28px; }
.help-nav-overview, .help-nav-link { display: flex; align-items: center; min-height: 42px; padding: 8px 12px; margin-left: -12px; border-radius: 6px; color: var(--ink-2); font-size: 14px; }
.help-nav-link { overflow-wrap: anywhere; }
.help-nav-overview:hover, .help-nav-link:hover { color: var(--ink); background: var(--surface); }
[aria-current='page'] { color: var(--ink); background: var(--surface); box-shadow: inset 2px 0 var(--edge-output); }
.help-nav-group { margin-top: 26px; }
.help-nav-label { margin-bottom: 4px; font-size: 12px; color: var(--ink-3); }
.help-local-note { border-top: 1px solid var(--line); margin-top: 36px; padding-top: 24px; font-size: 12px; color: var(--ink-3); line-height: 1.65; }
.help-local-note span { color: var(--ink-2); }
.help-local-note p { margin-top: 7px; }
.help-main { min-width: 0; padding-block: 56px 80px; outline: none; }
.help-menu { display: none; }
.help-footer { width: min(1320px, calc(100% - 80px)); margin-inline: auto; border-top: 1px solid var(--line); display: flex; flex-wrap: wrap; align-items: center; gap: 8px 28px; padding-block: 18px; color: var(--ink-3); font-size: 12px; }
.help-footer span { margin-right: auto; }
.help-footer a { display: inline-flex; align-items: center; min-height: 44px; }
.help-footer a:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 4px; }
@media (max-width: 1100px) { .help-grid { gap: 40px; grid-template-columns: 185px minmax(0, 1fr); } }
@media (max-width: 760px) {
  .help-header-inner, .help-grid, .help-footer { width: calc(100% - 40px); }
  .help-header-inner { min-height: 74px; gap: 14px; }
  .help-header-inner { flex-wrap: wrap; padding-block: 12px; gap: 8px 14px; }
  .help-preferences { margin-left: auto; }
  .help-studio { order: 1; flex-basis: 100%; min-height: 32px; margin-left: 0; }
  .help-grid { display: block; }
  .help-sidebar { padding-block: 12px; border-bottom: 1px solid var(--line); }
  .help-menu { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 44px; color: var(--ink-2); text-align: left; font-size: 13px; }
  .help-menu svg:last-child { margin-left: auto; }
  .help-menu svg { flex-shrink: 0; }
  .rotated { transform: rotate(180deg); }
  .help-navigation { display: none; position: static; padding: 12px; }
  .help-navigation.is-open { display: block; }
  .help-nav-group { margin-top: 16px; }
  .help-local-note { margin-top: 20px; padding-top: 16px; }
  .help-main { padding-block: 36px 52px; }
}
@media (max-width: 380px) { .help-studio { font-size: 12px; gap: 4px; } .help-header-inner { gap: 10px; } }
@media print { .help-header, .help-sidebar, .help-footer { display: none; } .help-grid { display: block; width: 100%; } .help-main { padding: 0; } }
</style>
