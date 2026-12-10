<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t } = useLocale()

import HelpShell from '~/features/help/HelpShell.vue'
import HelpArticle from '~/features/help/HelpArticle.vue'
import { HELP_ARTICLES } from '~/entities/help/articles'
definePageMeta({
  layout: 'marketing',
  key: route => route.path,
  validate: route => HELP_ARTICLES.some(article => article.slug === route.params.slug),
})
const route = useRoute()
const article = computed(() => HELP_ARTICLES.find(article => article.slug === route.params.slug)!)
useSeoMeta({ title: () => `${t(article.value.title)} — ${t('Help center')} · Vela`, description: () => t(article.value.summary), robots: 'noindex, nofollow' })
</script>

<template><HelpShell><HelpArticle :article="article" /></HelpShell></template>
