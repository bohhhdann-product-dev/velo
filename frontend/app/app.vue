<script setup lang="ts">
import { Toaster } from 'vue-sonner'
import { normalizeLocale, normalizeTheme, providePreferences, type Locale, type Theme } from '~/shared/i18n/useLocale'
import { useClerkLocale } from '~/shared/auth/useClerkLocale'
import 'vue-sonner/style.css'
import { useWorkspaceStore } from '~/stores/workspace'
import { isPublicLegalRoute } from '~/entities/legal/routes'
import { isPublicHelpRoute } from '~/entities/help/routes'
const WorkspaceGate = defineAsyncComponent(
  () => import('~/features/workspace/WorkspaceGate.vue'),
)
const localeCookie = useCookie<Locale>('vela-locale', { default: () => 'en', maxAge: 31536000, sameSite: 'lax', path: '/' })
const themeCookie = useCookie<Theme>('vela-theme', { default: () => 'dark', maxAge: 31536000, sameSite: 'lax', path: '/' })
localeCookie.value = normalizeLocale(localeCookie.value)
themeCookie.value = normalizeTheme(themeCookie.value)
const { locale, theme, t } = providePreferences(localeCookie, themeCookie)
useHead(() => ({ htmlAttrs: { lang: locale.value, 'data-theme': theme.value } }))
const config = useRuntimeConfig()
// Nuxt's page route waits for NuxtPage to mount. The auth gate can intentionally
// withhold that page, so this boundary must follow the router immediately.
const route = useRouter().currentRoute
const publicPage = computed(() => route.value.path === '/' || isPublicLegalRoute(route.value.path) || isPublicHelpRoute(route.value.path))
const workspace = useWorkspaceStore()
workspace.live = config.public.appMode === 'live'
const configured = Boolean(config.public.clerkPublishableKey)
if (configured) useClerkLocale(locale)
</script>

<template>
  <NuxtLayout v-if="publicPage"><NuxtPage /></NuxtLayout>
  <div
    v-else-if="workspace.live && !configured"
    class="flex min-h-screen flex-col items-center justify-center gap-3 p-8 text-center"
  >
    <h1 class="text-xl">{{ t('Your workspace needs a sign-in connection') }}</h1>
    <p class="text-ink-2">{{ t('Set the Clerk publishable key to open Vela in live mode.') }}</p>
    <NuxtLink to="/" class="underline">{{ t('Back to Vela') }}</NuxtLink>
  </div>
  <WorkspaceGate v-else-if="workspace.live">
    <NuxtLayout><NuxtPage /></NuxtLayout>
  </WorkspaceGate>
  <NuxtLayout v-else><NuxtPage /></NuxtLayout>
  <Toaster :theme="theme" position="bottom-center" :duration="3200" />
</template>
