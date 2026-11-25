<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { ArrowUpRight } from 'lucide-vue-next'
import HelpShell from '~/features/help/HelpShell.vue'
import HelpSearch from '~/features/help/HelpSearch.vue'
import { HELP_ARTICLES } from '~/entities/help/articles'
definePageMeta({ layout: 'marketing' })
useSeoMeta({ title: () => t('Help center — Vela'), description: () => t('Learn how to use the Vela developer API and local MCP adapter, with setup guides, examples and troubleshooting.'), robots: 'noindex, nofollow' })
</script>

<template>
  <HelpShell>
    <header class="help-intro"><p class="intro-label">{{ t('Documentation') }}</p><h1>{{ t('API & MCP') }}</h1><p class="intro-description">{{ t('Read your projects, check your balance and estimate generation costs from your own tools. Start here to connect to the local developer preview.') }}</p></header>
    <HelpSearch />
    <div class="help-overview">
      <section class="help-guides" aria-labelledby="guides-title"><h2 id="guides-title">{{ t('Guides & reference') }}</h2><NuxtLink v-for="article in HELP_ARTICLES" :key="article.slug" :to="`/help/${article.slug}`" class="help-guide"><div><p>{{ t(article.category) }}</p><h3>{{ t(article.title) }}</h3><span>{{ t(article.summary) }}</span></div><ArrowUpRight :size="19" aria-hidden="true" /></NuxtLink></section>
      <aside class="help-availability" aria-labelledby="availability-title"><h2 id="availability-title">{{ t('What you can do today') }}</h2><ul><li>{{ t('Browse available models') }}</li><li>{{ t('Check your token balance') }}</li><li>{{ t('List your saved projects') }}</li><li>{{ t('List saved generators') }}</li><li>{{ t('List asset metadata') }}</li><li>{{ t('Get a generation quote') }}</li></ul><p>{{ t('These operations do not spend Vela tokens. They do not generate or download media.') }}</p><NuxtLink to="/help/getting-started">{{ t('Check the setup requirements') }} <ArrowUpRight :size="15" aria-hidden="true" /></NuxtLink></aside>
    </div>
  </HelpShell>
</template>

<style scoped>
.help-intro { max-width: 680px; }
.intro-label { color: var(--ink-3); font-size: 13px; margin-bottom: 16px; }
.help-intro h1 { font-size: clamp(38px, 4.5vw, 56px); line-height: 1.1; letter-spacing: -.04em; font-weight: 600; }
.intro-description { color: var(--ink-2); font-size: 16px; line-height: 1.75; margin-top: 20px; max-width: 58ch; }
.help-overview { display: grid; grid-template-columns: minmax(0, 1fr) 250px; gap: 52px; align-items: start; }
.help-guides h2 { font-size: 15px; font-weight: 500; margin-bottom: 20px; }
.help-guide { display: flex; align-items: center; gap: 24px; justify-content: space-between; padding-block: 24px; border-top: 1px solid var(--line); }
.help-guide:last-child { border-bottom: 1px solid var(--line); }
.help-guide p { color: var(--ink-3); font-size: 12px; margin-bottom: 6px; }
.help-guide h3 { font-size: 18px; font-weight: 500; line-height: 1.4; }
.help-guide span { display: block; color: var(--ink-2); font-size: 13px; line-height: 1.7; margin-top: 8px; }
.help-guide svg { flex-shrink: 0; color: var(--ink-3); }
.help-guide:hover h3 { text-decoration: underline; text-underline-offset: 5px; }
.help-guide:hover svg { color: var(--accent); }
.help-availability { margin-top: 42px; padding: 22px; border: 1px solid var(--line-strong); border-radius: var(--radius-control); }
.help-availability h2 { font-size: 14px; font-weight: 500; line-height: 1.5; }
.help-availability ul { margin-top: 20px; font-size: 13px; color: var(--ink-2); line-height: 1.6; }
.help-availability li + li { margin-top: 12px; }
.help-availability p { margin-top: 22px; padding-top: 20px; border-top: 1px solid var(--line); color: var(--ink-3); font-size: 12px; line-height: 1.8; }
.help-availability a { display: inline-flex; gap: 8px; align-items: center; margin-top: 14px; min-height: 44px; font-size: 12px; color: var(--ink-2); }
.help-availability a:hover { color: var(--ink); }
.help-availability svg { flex-shrink: 0; }
@media (max-width: 1100px) { .help-overview { grid-template-columns: 1fr; gap: 28px; } .help-availability { margin-top: 0; } .help-availability ul { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 24px; } .help-availability li + li { margin: 0; } }
@media (max-width: 380px) { .help-availability ul { grid-template-columns: 1fr; } }
</style>
