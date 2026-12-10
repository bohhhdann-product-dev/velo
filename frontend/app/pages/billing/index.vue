<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import TokenMark from '~/shared/ui/TokenMark.vue'
import { ArrowLeft, ArrowUpRight, ChevronDown, History, Check } from 'lucide-vue-next'
import VButton from '~/shared/ui/VButton.vue'
import { useBillingStore } from '~/stores/billing'
import { useWorkspaceStore } from '~/stores/workspace'
import { formatTokens, formatPrice, type TokenWallet } from '~/entities/billing/types'

useHead({ title: 'Tokens · Vela' })
const billing = useBillingStore()
const workspace = useWorkspaceStore()
const pending = shallowRef<string | null>(null)
const checkoutError = shallowRef('')
onMounted(() => void billing.refresh())
async function buy(packId: string) {
  if (pending.value) return
  pending.value = packId
  checkoutError.value = ''
  try {
    const checkout = await billing.createCheckout(packId)
    await navigateTo(`/billing/checkout/${checkout.id}`)
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') return
    checkoutError.value = cause instanceof Error ? cause.message : 'Could not open checkout. Try again.'
  } finally { pending.value = null }
}
function dateLabel(value: number) {
  return new Date(value).toLocaleString(locale.value === 'uk' ? 'uk-UA' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
function activityLabel(entry: TokenWallet['ledger'][number]) {
  if (entry.kind === 'welcome') return t('Welcome tokens')
  if (entry.kind === 'demo_purchase')
    return t('Test purchase · {count} tokens', { count: formatTokens(entry.amount, locale.value) })
  if (entry.kind === 'spend') return t('Generation completed')
  // Reservation amounts are currently present only in the server's system label.
  const reserved = entry.kind === 'reserve' && /^Reserved (\d+) tokens for generation$/.exec(entry.label)
  if (reserved) return t('Reserved {count} tokens for generation', { count: formatTokens(Number(reserved[1]), locale.value) })
  const released = entry.kind === 'release' && /^(\d+) reserved tokens returned$/.exec(entry.label)
  if (released) return t('{count} reserved tokens returned', { count: formatTokens(Number(released[1]), locale.value) })
  // Admin grant reasons and unknown labels are user content, even if they match a UI key.
  return entry.label
}
</script>

<template>
  <div class="billing-page">
    <NuxtLink to="/studio" class="billing-back"><ArrowLeft class="size-4" /> {{ t('Back to studio') }}</NuxtLink>
    <header class="billing-heading">
      <div class="billing-intro"><h1>{{ t('Tokens') }}</h1><p>{{ t('One balance for your images and videos.') }}</p></div>
      <div v-if="billing.wallet" class="wallet-summary" aria-live="polite">
        <TokenMark class="wallet-mark" />
        <div class="wallet-copy"><span>{{ t('Available balance') }}</span><strong>{{ formatTokens(billing.wallet.availableTokens, locale) }} <small>{{ t('tokens') }}</small></strong>
        <span v-if="billing.wallet.reservedTokens">{{ formatTokens(billing.wallet.reservedTokens, locale) }} {{ t('reserved for generations') }}</span></div>
      </div>
    </header>
    <div v-if="!workspace.live" class="billing-message">{{ t('Token purchases are available in a signed-in workspace. This is a temporary canvas demo.') }}</div>
    <div v-else-if="billing.error" class="billing-message" role="alert">{{ t(billing.error) }} <button class="billing-text-button" @click="billing.refresh">{{ t('Try again') }}</button></div>
    <div v-else-if="!billing.wallet" class="billing-message" role="status">{{ t('Loading your balance…') }}</div>
    <template v-if="billing.wallet">
      <div v-if="billing.wallet.demoCheckoutEnabled" class="billing-notice"><span class="demo-label">{{ t('Test payments') }}</span><p>{{ t('Try buying tokens without a charge. Test purchases do not enable paid generation.') }}</p></div>
      <div v-else class="billing-notice"><p>{{ t('Purchases are not available yet. You can still view your balance and generation prices.') }}</p></div>
      <section aria-labelledby="token-packs-heading">
        <div class="billing-section-heading"><h2 id="token-packs-heading">{{ t('Buy tokens') }}</h2><span>{{ t('1,000 tokens = $1 · No subscription') }}</span></div>
        <div class="token-packs">
          <article v-for="pack in billing.wallet.packs" :key="pack.id" class="token-pack">
            <div class="pack-mark"><TokenMark /><span>{{ t('One-time top-up') }}</span></div>
            <h3>{{ formatTokens(pack.tokens, locale) }} <span>{{ t('tokens') }}</span></h3>
            <p class="pack-price">{{ formatPrice(pack.priceCents, locale) }} <span>{{ pack.currency }}</span></p>
            <VButton variant="primary" :disabled="Boolean(pending) || !billing.wallet.demoCheckoutEnabled" @click="buy(pack.id)">
              {{ pending === pack.id ? t('Opening checkout…') : t('Buy tokens') }}<ArrowUpRight v-if="pending !== pack.id" class="size-4" />
            </VButton>
          </article>
        </div>
        <div class="billing-benefits"><span><Check class="size-3.5" />{{ t('Images and video') }}</span><span><Check class="size-3.5" />{{ t('Choose any available model') }}</span><span><Check class="size-3.5" />{{ t('Price shown before you generate') }}</span></div>
        <p v-if="checkoutError" class="billing-error" role="alert">{{ t(checkoutError) }}</p>
        <p class="billing-fineprint">{{ t('Every account starts with') }} {{ formatTokens(billing.wallet.welcomeTokens, locale) }} {{ t('welcome tokens. The generator shows the price for your model, quality, references and output count before you run it.') }}</p>
      </section>
      <details class="token-activity">
        <summary><History class="size-4" /><span>{{ t('Token activity') }}</span><ChevronDown class="activity-chevron size-4" /></summary>
        <div class="activity-content">
        <div class="activity-toolbar"><span>{{ t('Purchases and generations') }}</span><button class="billing-text-button" :disabled="billing.loading" @click="billing.refresh">{{ billing.loading ? t('Refreshing…') : t('Refresh') }}</button></div>
        <div v-if="!billing.wallet.ledger.length" class="billing-message">{{ t('Your token activity will appear here.') }}</div>
        <ul v-else class="activity-list">
          <li v-for="entry in billing.wallet.ledger" :key="entry.id">
            <div><span>{{ activityLabel(entry) }}</span><time :datetime="new Date(entry.createdAt).toISOString()">{{ dateLabel(entry.createdAt) }}</time></div>
            <strong v-if="entry.kind === 'reserve' || entry.kind === 'release'">{{ entry.kind === 'reserve' ? t('Reserved') : t('Released') }}</strong>
            <strong v-else :class="{ positive: entry.amount > 0 }">{{ entry.amount > 0 ? '+' : '' }}{{ formatTokens(entry.amount, locale) }} <small>{{ t('tokens') }}</small></strong>
          </li>
        </ul>
        <p class="billing-fineprint">{{ t('Tokens are reserved when a generation starts. Failed or cancelled outputs release their reservation. Unconfirmed requests stay reserved until their outcome is known.') }}</p>
        </div>
      </details>
    </template>
  </div>
</template>

<style scoped>
.billing-page { height: 100%; overflow-y: auto; max-width: 1080px; margin: 0 auto; padding: 32px clamp(20px, 4vw, 56px) 64px; }
.billing-back { display: inline-flex; align-items: center; gap: 8px; color: var(--ink-2); font-size: 13px; margin-bottom: 34px; }
.billing-back:hover { color: var(--ink); }
.billing-heading { display: flex; justify-content: space-between; align-items: center; gap: 28px; margin-bottom: 30px; }
.billing-intro, .wallet-copy { min-width: 0; }
.billing-heading h1 { margin: 0 0 10px; font-size: 34px; font-weight: 550; letter-spacing: -.04em; }
.billing-heading p { max-width: 240px; font-size: 14px; line-height: 1.6; color: var(--ink-2); }
.wallet-summary { display: flex; align-items: center; gap: 18px; padding: 22px 26px; border: 1px solid var(--line); border-radius: 18px; background: var(--surface); }
.wallet-mark { --token-size: 54px; }
.wallet-copy { display: flex; flex-direction: column; gap: 4px; }
.wallet-copy > span { font-size: 12px; color: var(--ink-2); overflow-wrap: anywhere; }
.wallet-summary strong { font-size: 30px; font-weight: 500; font-variant-numeric: tabular-nums; letter-spacing: -.035em; overflow-wrap: anywhere; }
.wallet-summary small { font-size: 13px; font-weight: 400; letter-spacing: 0; color: var(--ink-2); }
.billing-notice { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px; margin-bottom: 34px; padding: 12px 0 12px 14px; border-left: 2px solid var(--line-strong); font-size: 12px; line-height: 1.6; color: var(--ink-2); }
.demo-label { color: var(--ink); font-weight: 500; flex-shrink: 0; }
.billing-notice p { flex: 1 1 320px; }
.billing-section-heading { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px; margin-bottom: 16px; }
.billing-section-heading h2 { font-size: 17px; font-weight: 500; }
.billing-section-heading > span { font-size: 12px; color: var(--ink-2); }
.token-packs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.token-pack { min-width: 0; padding: 22px; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); transition: border-color .15s, background .15s; }
.token-pack:focus-within, .token-pack:hover { border-color: var(--line-strong); }
.pack-mark { display: flex; align-items: center; gap: 8px; margin-bottom: 32px; }
.pack-mark > span { font-size: 11px; color: var(--ink-3); }
.token-pack h3 { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 6px; font-size: 28px; font-weight: 550; line-height: 1.2; letter-spacing: -.035em; overflow-wrap: anywhere; }
.token-pack h3 span { font-size: 12px; color: var(--ink-2); font-weight: 400; letter-spacing: 0; }
.pack-price { font-size: 17px; margin: 12px 0 26px; font-variant-numeric: tabular-nums; }
.pack-price span { color: var(--ink-3); font-size: 11px; }
.token-pack button { width: 100%; }
.billing-benefits { display: flex; flex-wrap: wrap; gap: 10px 22px; margin-top: 20px; color: var(--ink-2); font-size: 12px; }
.billing-benefits span { display: flex; align-items: center; gap: 6px; }
.billing-benefits svg { flex-shrink: 0; color: var(--accent); }
.billing-fineprint { margin-top: 16px; max-width: 720px; font-size: 12px; line-height: 1.65; color: var(--ink-3); }
.token-activity { margin-top: 34px; border-top: 1px solid var(--line); }
.token-activity > summary { display: flex; align-items: center; gap: 9px; padding: 18px 0; cursor: pointer; list-style: none; font-size: 13px; color: var(--ink-2); }
.token-activity > summary::-webkit-details-marker { display: none; }
.token-activity > summary:hover { color: var(--ink); }
.activity-chevron { margin-left: auto; flex-shrink: 0; transition: transform .15s; }
.token-activity[open] .activity-chevron { transform: rotate(180deg); }
.activity-content { padding-bottom: 8px; }
.activity-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 6px 0 12px; color: var(--ink-3); font-size: 12px; }
.activity-list { list-style: none; padding: 0; }
.activity-list li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 18px; padding: 16px 0; border-bottom: 1px solid var(--line); }
.activity-list li > div { display: flex; flex: 1 1 180px; min-width: 0; flex-direction: column; gap: 5px; font-size: 13px; overflow-wrap: anywhere; }
.activity-list time { color: var(--ink-3); font-size: 12px; }
.activity-list strong { max-width: 100%; margin-left: auto; overflow-wrap: anywhere; text-align: right; font-size: 14px; font-weight: 500; font-variant-numeric: tabular-nums; }
.activity-list small { color: var(--ink-2); font-size: 12px; font-weight: 400; }
.activity-list .positive { color: var(--accent); }
.billing-text-button { color: var(--ink-2); font-size: 12px; text-decoration: underline; text-underline-offset: 3px; }
.billing-text-button:disabled { opacity: .5; }
.billing-message { padding: 24px 0; font-size: 14px; line-height: 1.6; color: var(--ink-2); overflow-wrap: anywhere; }
.billing-error { margin-top: 14px; font-size: 13px; color: var(--danger); overflow-wrap: anywhere; }
@media (max-width: 850px) {
  .token-packs { grid-template-columns: 1fr; }
  .token-pack { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px 20px; align-items: center; }
  .pack-mark { margin: 0; grid-column: 1 / -1; }
  .token-pack h3 { font-size: 26px; }
  .pack-price { margin: 0; text-align: right; }
  .token-pack button { grid-column: 1 / -1; margin-top: 5px; }
}
@media (max-width: 580px) {
  .billing-heading { flex-direction: column; align-items: stretch; gap: 24px; }
  .billing-heading p { max-width: none; }
  .wallet-summary { padding: 18px; gap: 12px; }
  .wallet-mark { --token-size: 40px; }
  .wallet-summary strong { font-size: 25px; }
  .activity-list strong small { display: block; }
}
@media (max-width: 420px) {
  .token-pack { grid-template-columns: minmax(0, 1fr); padding: 18px; }
  .pack-price { text-align: left; }
  .wallet-summary { flex-wrap: wrap; }
}
</style>
