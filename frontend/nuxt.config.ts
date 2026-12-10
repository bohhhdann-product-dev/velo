import { env } from 'node:process'
import tailwindcss from '@tailwindcss/vite'
import { createDeveloperDevIngress } from './server/utils/developer-local'

export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  ssr: true,
  // Public content is readable before JavaScript; the editor keeps its client-only lifecycle.
  routeRules: {
    '/': { ssr: true },
    '/help': { ssr: true, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/help/**': { ssr: true, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/legal': { ssr: true, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/legal/releases/**': { ssr: true, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/terms': { ssr: true, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/privacy': { ssr: true, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/acceptable-use': { ssr: true, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/refunds': { ssr: true, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/cookies': { ssr: true, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/studio': { ssr: false, headers: { 'X-Robots-Tag': 'noindex' } },
    '/p/**': { ssr: false, headers: { 'X-Robots-Tag': 'noindex' } },
    '/characters': { ssr: false, headers: { 'X-Robots-Tag': 'noindex' } },
    '/characters/**': { ssr: false, headers: { 'X-Robots-Tag': 'noindex' } },
    '/library': { ssr: false, headers: { 'X-Robots-Tag': 'noindex' } },
    '/favorites': { ssr: false, headers: { 'X-Robots-Tag': 'noindex' } },
    '/billing': { ssr: false, headers: { 'X-Robots-Tag': 'noindex' } },
    '/integrations': { ssr: false, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/billing/**': { ssr: false, headers: { 'X-Robots-Tag': 'noindex' } },
    '/vl-admin-panel': { ssr: false, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
  },
  devtools: { enabled: false },
  hooks: {
    'nitro:config'(config) {
      if (!config.dev) return
      const handler = createDeveloperDevIngress()
      config.devHandlers = [
        { route: '/api/developer', handler },
        { route: '/api/v1', handler },
        { route: '/api/identity/verification/sessions', handler },
        ...(config.devHandlers ?? []),
      ]
    },
  },
  modules: [
    '@pinia/nuxt',
    '@vueuse/nuxt',
    ...(env.CLERK_PUBLISHABLE_KEY || env.NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY
      ? [
          [
            '@clerk/nuxt',
            {
              publishableKey:
                env.CLERK_PUBLISHABLE_KEY || env.NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
              skipServerMiddleware: true,
              signInUrl: '/studio',
              signUpUrl: '/studio?auth=sign-up',
              afterSignOutUrl: '/',
            },
          ] as [string, Record<string, unknown>],
        ]
      : []),
  ],
  runtimeConfig: {
    clerk: { secretKey: env.CLERK_SECRET_KEY || '' },
    public: {
      appMode: env.NUXT_PUBLIC_APP_MODE || 'demo',
      clerkPublishableKey:
        env.CLERK_PUBLISHABLE_KEY || env.NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY || '',
    },
  },
  css: ['~/assets/css/main.css'],
  vite: {
    plugins: [tailwindcss()],
  },
  app: {
    head: {
      title: 'Vela',
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
      meta: [
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover',
        },
        {
          name: 'description',
          content: 'Create images and video with AI. Simply.',
        },
      ],
      htmlAttrs: { lang: 'en', 'data-theme': 'dark' },
      // Client-only workspace routes still apply saved appearance before paint.
      script: [{ key: 'vela-preferences', innerHTML: `(function(){var c=document.cookie;var t=c.match(/(?:^|; )vela-theme=(dark|light)(?:;|$)/);var l=c.match(/(?:^|; )vela-locale=(en|uk)(?:;|$)/);if(t)document.documentElement.dataset.theme=t[1];if(l)document.documentElement.lang=l[1]})()` }],
    },
  },
})
