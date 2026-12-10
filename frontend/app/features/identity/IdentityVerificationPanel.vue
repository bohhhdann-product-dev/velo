<script setup lang="ts">
import { Check, ScanFace, ShieldCheck, LoaderCircle, RefreshCw } from 'lucide-vue-next'
import { useIdentityStore } from '~/stores/identity'
import { useWorkspaceStore } from '~/stores/workspace'
import { useLocale } from '~/shared/i18n/useLocale'
import VButton from '~/shared/ui/VButton.vue'
const identity = useIdentityStore()
const workspace = useWorkspaceStore()
const { t } = useLocale()
onMounted(() => { void identity.load() })
const pending = computed(() => identity.verification?.status === 'pending')
const rejected = computed(() => identity.verification?.status === 'rejected')
const unavailable = computed(() => identity.verification?.mode === 'unavailable')
</script>
<template>
  <section class="verification-panel" :aria-busy="identity.busy || undefined" aria-labelledby="verification-title">
    <div class="verification-icon"><ShieldCheck v-if="identity.canCreateReal" /><ScanFace v-else /></div>
    <div class="verification-content">
      <p class="verification-label">{{ t('Identity verification') }} <span>{{ t('Test mode') }}</span></p>
      <h2 id="verification-title">{{ identity.canCreateReal ? t('Test verification complete') : t('Verify once. Use your own photos.') }}</h2>
      <p v-if="identity.canCreateReal">{{ t('Your account has an approved test verification. You can continue without repeating it for each character.') }}</p>
      <p v-else>{{ t('Real-person characters need identity verification for this account before you add photos. This step is separate from signing up.') }}</p>
      <p class="verification-note">{{ t('This is a simulated check. No identity documents or selfie are collected, and no verification provider is contacted.') }}</p>
      <p v-if="!workspace.live" class="verification-note">{{ t('In this demo, the test result lasts for this browser session.') }}</p>
      <p v-if="rejected && !unavailable" class="verification-error" role="status">{{ t('The test verification was not approved. You can start a new test attempt.') }}</p>
      <p v-if="identity.error" class="verification-error" role="alert">{{ t(identity.error) }}</p>
      <p v-if="unavailable" class="verification-error" role="status">{{ t('Test verification is unavailable in this environment. Your previous result does not unlock real-person characters here.') }}</p>
      <div class="verification-actions">
        <span v-if="identity.canCreateReal" class="verification-approved"><Check class="size-4" />{{ t('Approved for local testing') }}</span>
        <template v-else-if="!unavailable && identity.verification">
          <VButton v-if="pending" variant="primary" :disabled="identity.busy" @click="identity.completeMock()"><LoaderCircle v-if="identity.busy" class="size-4 animate-spin" />{{ t('Complete test verification') }}</VButton>
          <VButton v-else-if="identity.verification.canStart" variant="primary" :disabled="identity.busy" @click="identity.start()"><LoaderCircle v-if="identity.busy" class="size-4 animate-spin" />{{ rejected ? t('Try verification again') : t('Start test verification') }}</VButton>
        </template>
        <VButton v-if="identity.error || unavailable || !identity.verification" :disabled="identity.busy" @click="identity.load()"><RefreshCw class="size-4" />{{ identity.busy ? t('Checking verification…') : t('Check again') }}</VButton>
      </div>
    </div>
  </section>
</template>
<style scoped>
.verification-panel { display: flex; gap: 22px; padding: clamp(20px, 3vw, 32px); border: 1px solid var(--line); border-radius: 20px; background: var(--panel-bg, var(--surface)); }
.verification-icon { display: grid; place-items: center; width: 52px; height: 52px; flex: 0 0 auto; border: 1px solid var(--line); border-radius: 15px; color: var(--sage-ink); background: var(--control-hover); }
.verification-icon svg { width: 25px; height: 25px; stroke-width: 1.4; }
.verification-content { min-width: 0; flex: 1; }
.verification-label { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 12px; color: var(--ink-2); margin-bottom: 13px; }
.verification-label span { border: 1px solid var(--line); border-radius: 5px; padding: 2px 6px; font-size: 10px; }
.verification-content h2 { font-size: clamp(21px, 2vw, 26px); line-height: 1.2; letter-spacing: -.5px; font-weight: 550; margin-bottom: 12px; }
.verification-content p:not(.verification-label) { font-size: 13px; line-height: 1.7; max-width: 620px; color: var(--ink-2); }
.verification-content .verification-note { font-size: 12px; color: var(--ink-3); margin-top: 10px; }
.verification-content .verification-error { margin-top: 14px; color: var(--error-ink); overflow-wrap: anywhere; }
.verification-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 22px; }
.verification-approved { display: inline-flex; align-items: center; gap: 8px; color: var(--sage-ink); font-size: 13px; }
@media (max-width: 600px) { .verification-panel { flex-direction: column; gap: 16px; } .verification-actions > button { width: 100%; } }
</style>
