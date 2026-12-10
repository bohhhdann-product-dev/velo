<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import TokenMark from '~/shared/ui/TokenMark.vue'
import { Plus } from 'lucide-vue-next'
import { useBillingStore } from '~/stores/billing'
import { useWorkspaceStore } from '~/stores/workspace'

const billing = useBillingStore()
const workspace = useWorkspaceStore()
const balanceLabel = computed(() => billing.error ? t('Balance unavailable') : billing.wallet
  ? t('{count} tokens', { count: new Intl.NumberFormat(locale.value === 'uk' ? 'uk-UA' : 'en-US').format(billing.wallet.availableTokens) })
  : t('Loading balance…'))
onMounted(() => void billing.refresh())
function refreshOnFocus() { void billing.refresh() }
onMounted(() => window.addEventListener('focus', refreshOnFocus))
onBeforeUnmount(() => window.removeEventListener('focus', refreshOnFocus))
</script>

<template>
  <NuxtLink v-if="workspace.live" to="/billing" class="token-balance" :aria-label="t('Token balance and purchases')" :title="t('Tokens · Buy tokens')">
    <TokenMark class="balance-mark" />
    <span class="sidebar-label token-balance-copy">
      <strong>{{ balanceLabel }}</strong>
      <small>{{ t('Buy tokens') }}</small>
    </span>
    <Plus class="size-4 shrink-0 sidebar-label" />
  </NuxtLink>
</template>

<style scoped>
.token-balance { display: flex; align-items: center; gap: 10px; min-height: 44px; border: 1px solid var(--line); border-radius: var(--radius-xs); padding: 12px; margin-bottom: 14px; color: var(--ink-2); line-height: 1.4; transition: background .15s, border-color .15s; }
.token-balance:hover, .token-balance.router-link-active { background: var(--surface-2); border-color: var(--line-strong); color: var(--ink); }
.balance-mark { --token-size: 24px; }
.token-balance-copy { flex: 1; min-width: 0; }
.token-balance-copy strong { display: block; font-size: 13px; font-weight: 500; overflow-wrap: anywhere; }
.token-balance-copy small { display: block; font-size: 12px; margin-top: 3px; color: var(--accent); }
</style>
