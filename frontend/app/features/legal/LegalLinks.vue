<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { LEGAL_LINKS } from '~/entities/legal/routes'
</script>

<template>
  <nav class="legal-links" :aria-label="t('Legal documents')">
    <NuxtLink to="/legal" class="legal-link">{{ t('All documents') }}</NuxtLink>
    <NuxtLink v-for="link in LEGAL_LINKS" :key="link.id" :to="link.path" class="legal-link">
      {{ t(link.title) }}
    </NuxtLink>
  </nav>
</template>

<style scoped>
.legal-links { display: flex; flex-wrap: wrap; gap: 4px 24px; }
.legal-link { display: inline-flex; align-items: center; min-height: 44px; color: var(--ink-2); font-size: 13px; text-underline-offset: 5px; }
.legal-link:hover, .legal-link.router-link-exact-active { color: var(--ink); text-decoration: underline; }
@media print { .legal-links { display: none; } }
</style>
