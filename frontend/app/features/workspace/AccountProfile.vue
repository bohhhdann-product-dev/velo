<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { UserButton } from '@clerk/nuxt/components'
import { useUser } from '@clerk/nuxt/composables'
const { user } = useUser()
</script>
<template>
  <div class="profile-row">
    <UserButton />
    <span class="sidebar-label"
      >{{ user?.firstName || t('Your account') }}<small>{{ t('Personal account') }}</small></span
    >
  </div>
</template>
