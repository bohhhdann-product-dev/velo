<script setup lang="ts">
import DisplayPreferences from '~/shared/preferences/DisplayPreferences.vue'
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import VelaBrand from '~/shared/ui/VelaBrand.vue'
import { SignIn, SignUp } from '@clerk/nuxt/components'
import { ArrowLeft } from 'lucide-vue-next'
import '~/assets/css/public.css'
// This screen renders outside NuxtPage while authentication is pending.
const router = useRouter()
const route = router.currentRoute
const signingUp = computed(() => route.value.query.auth === 'sign-up')
// Keep deep-link context through either Clerk form. The hash belongs to Clerk's
// current authentication step and must not be copied into the workspace URL.
const destinationQuery = computed(() => {
  const query = { ...route.value.query }
  delete query.auth
  return query
})
const destinationUrl = computed(() => router.resolve({
  path: route.value.path,
  query: destinationQuery.value,
}).href)
const signUpUrl = computed(() => router.resolve({
  path: route.value.path,
  query: { ...destinationQuery.value, auth: 'sign-up' },
}).href)
const appearance = {
  variables: {
    colorPrimary: 'var(--accent)',
    colorBackground: 'var(--surface)',
    colorText: 'var(--ink)',
    colorTextSecondary: 'var(--ink-2)',
    colorInputBackground: 'var(--surface-2)',
    colorInputText: 'var(--ink)',
    borderRadius: 'var(--radius-control)',
    fontFamily: 'var(--font-ui)',
  },
  elements: {
    formFieldInput: {
      minHeight: '44px',
      backgroundColor: 'var(--surface-2)',
      color: 'var(--ink)',
    },
    formButtonPrimary: { minHeight: '44px', height: 'auto', whiteSpace: 'normal', color: 'var(--accent-ink, var(--ink-inverse))', fontWeight: '600' },
    socialButtonsBlockButton: { minHeight: '44px', height: 'auto', whiteSpace: 'normal' },
    footerAction: { flexWrap: 'wrap', gap: '4px 8px' },
    footerActionLink: { whiteSpace: 'normal', overflowWrap: 'anywhere' },
    cardBox: { boxShadow: 'none', width: '100%', maxWidth: '400px' },
    rootBox: { width: '100%', maxWidth: '400px' },
  },
}
</script>
<template>
  <div class="vela-public studio-entrance">
    <div class="entrance-form-side">
      <header class="entrance-header">
        <NuxtLink to="/" class="public-wordmark" :aria-label="t('Vela home')"
          ><VelaBrand /></NuxtLink
        ><NuxtLink to="/" class="entrance-back"
          ><ArrowLeft aria-hidden="true" /> {{ t('Back to Vela') }}</NuxtLink
        >
      <DisplayPreferences />
    </header>
      <main class="entrance-main">
        <SignUp
          v-if="signingUp"
          :key="`up:${route.path}`"
          routing="hash"
          :sign-in-url="destinationUrl"
          :force-redirect-url="destinationUrl"
          :appearance="appearance"
        />
        <SignIn
          v-else
          :key="`in:${route.path}`"
          routing="hash"
          :sign-up-url="signUpUrl"
          :force-redirect-url="destinationUrl"
          :appearance="appearance"
        />
        <p class="entrance-preview">
          {{ t('Prepare your next Reel, Story or Short.') }}<br />{{ t('Generation is coming soon; you can set up characters and references now.') }}
        </p>
      </main>
      <footer class="entrance-bottom"><span>{{ t('SFW content for creators and teams.') }}</span><NuxtLink to="/legal" class="entrance-legal-link">{{ t('Legal documents (draft)') }}</NuxtLink></footer>
    </div>
    <aside class="entrance-art" :aria-label="t('Vela concept artwork')">
      <img
        src="/landing/scene-1672.webp"
        :alt="t('A woman holding yellow silk in the sea breeze')"
        width="1672"
        height="941"
      />
      <div>
        <p>{{ t('A coastal lifestyle concept') }}</p>
        <span class="art-disclosure">{{ t('Visual reference featuring a fictional creator') }}</span>
      </div>
    </aside>
  </div>
</template>
<style scoped>
.studio-entrance {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  min-height: 100dvh;
}
.entrance-form-side {
  display: flex;
  flex-direction: column;
  padding: 28px 40px;
  min-width: 0;
}
.entrance-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.entrance-back {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  min-height: 44px;
  color: var(--print-muted);
}
.entrance-back svg {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
}
.entrance-main {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 48px 0 32px;
  width: min(100%, 400px);
  min-width: 0;
  margin-inline: auto;
}
.entrance-preview {
  overflow-wrap: anywhere;
  font-size: 13px;
  line-height: 1.9;
  color: var(--print-muted);
  text-align: center;
  margin-top: 24px;
}
.entrance-bottom {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
  font-size: 12px;
  color: var(--print-muted);
}
.entrance-legal-link { display: inline-flex; align-items: center; min-height: 44px; text-underline-offset: 5px; }
.entrance-legal-link:hover { color: var(--ink); text-decoration: underline; }
.entrance-art {
  position: relative;
  min-height: 100%;
  overflow: hidden;
  background: #8b9582;
}
.entrance-art > img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 70% center;
}
.entrance-art::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(0deg, #1e281cb3, transparent 65%);
}
.entrance-art > div {
  position: absolute;
  bottom: 55px;
  left: 45px;
  right: 35px;
  z-index: 1;
  color: #fffdf4;
}
.entrance-art p {
  font-size: clamp(32px, 3vw, 44px);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: -0.04em;
  margin-top: 24px;
}
.art-disclosure {
  display: block;
  font-size: 13px;
  margin-top: 12px;
}
@media (max-width: 850px) {
  .studio-entrance {
    grid-template-columns: 1fr;
  }
  .entrance-art {
    display: none;
  }
  .entrance-form-side {
    padding: 20px 24px;
    min-height: 100dvh;
  }
  .entrance-main {
    padding-top: 40px;
  }
  .entrance-bottom {
    text-align: center;
    margin-top: 12px;
  }
}
@media (max-width: 380px) {
  .entrance-form-side {
    padding: 18px 12px;
  }
  .entrance-header {
    padding-inline: 6px;
  }
  .entrance-main :deep(.cl-card) {
    padding-inline: 20px;
  }
  .entrance-main :deep(.cl-footer) {
    padding-inline: 18px;
  }
}
</style>
