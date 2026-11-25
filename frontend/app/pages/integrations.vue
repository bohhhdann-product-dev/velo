<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { ArrowUpRight, KeyRound, Plus, RefreshCw, Copy, Plug } from 'lucide-vue-next'
import VButton from '~/shared/ui/VButton.vue'
import VModal from '~/shared/ui/VModal.vue'
import CredentialForm from '~/features/developer/CredentialForm.vue'
import CredentialReveal from '~/features/developer/CredentialReveal.vue'
import McpSetup from '~/features/developer/McpSetup.vue'
import { createCredentialClient } from '~/features/developer/credentialClient'
import { DEVELOPER_SCOPES, type CreateCredentialInput, type DeveloperCredential } from '~/entities/developer/types'
import type { McpClient } from '~/entities/developer/configuration'
import { useWorkspaceStore } from '~/stores/workspace'

useHead({ title: 'API & MCP · Vela' })
const route = useRoute()
const workspace = useWorkspaceStore()
const client = createCredentialClient(workspace.request, () => workspace.sessionVersion)
const { setup, setupError, metadataLoaded, credentials, revealed, loading, busy, error, unavailable, outcomeUnknown, reconciliationReady } = client
const tab = computed(() => route.query.tab === 'mcp' ? 'mcp' : 'api')
const showCreate = shallowRef(false)
const forMcp = shallowRef(false)
const mcpClient = shallowRef<McpClient>('claude')
const revokeTarget = shallowRef<DeveloperCredential | null>(null)
const revokeOpen = computed({ get: () => Boolean(revokeTarget.value), set: value => { if (!value) revokeTarget.value = null } })
const copyStatus = shallowRef('')
const now = shallowRef(Date.now())
let clock: ReturnType<typeof setInterval> | undefined
let createOpener: HTMLElement | null = null
let revokeOpener: HTMLElement | null = null
let revoked = false
const activeKeys = computed(() => credentials.value.filter(key => !key.revokedAt && Date.parse(key.expiresAt) > now.value).length)
const canCreate = computed(() => metadataLoaded.value && !busy.value && !loading.value && !revealed.value && !outcomeUnknown.value && activeKeys.value < 10 && credentials.value.length < 100)
const newName = computed(() => forMcp.value ? `${mcpClient.value === 'claude' ? 'Claude Desktop' : 'ChatGPT / Codex'} connection` : 'My API key')
onMounted(() => { if (workspace.live) void client.load(); clock = setInterval(() => { now.value = Date.now() }, 30000) })
onBeforeUnmount(() => { clearInterval(clock); client.dispose() })
watch(() => workspace.sessionVersion, () => { showCreate.value = false; revokeTarget.value = null; copyStatus.value = '' }, { flush: 'sync' })
function openCreate(mcp = false) {
  if (canCreate.value) {
    createOpener = document.activeElement as HTMLElement | null
    forMcp.value = mcp; showCreate.value = true
  }
}
async function create(input: CreateCredentialInput) {
  const created = await client.create(input)
  // Recovery controls live outside the dialog; never leave a retry-looking form over them.
  if (created || outcomeUnknown.value || !metadataLoaded.value) showCreate.value = false
}
function openRevoke(key: DeveloperCredential) {
  revokeOpener = document.activeElement as HTMLElement | null
  revoked = false; revokeTarget.value = key
}
async function revoke() {
  if (revokeTarget.value && await client.revoke(revokeTarget.value.id)) {
    revoked = true; revokeTarget.value = null
  }
}
function focusAfterDialog(event: Event, target: HTMLElement | null) {
  event.preventDefault()
  const available = target?.isConnected && !target.matches(':disabled') ? target : null
  const fallback = document.getElementById('keys-title') ?? document.getElementById('integrations-title')
  const focusTarget = available ?? fallback
  focusTarget?.focus({ preventScroll: true })
}
function restoreCreateFocus(event: Event) {
  const target = revealed.value ? document.getElementById('key-created-title')
    : outcomeUnknown.value ? document.getElementById('credential-recovery')
      : !metadataLoaded.value ? document.getElementById('integration-error') : createOpener
  focusAfterDialog(event, target); createOpener = null
}
function restoreRevokeFocus(event: Event) {
  focusAfterDialog(event, revoked ? document.getElementById('keys-title') : revokeOpener)
  revokeOpener = null
}
async function copyEndpoint() {
  if (!setup.value) return
  const version = workspace.sessionVersion
  try { await navigator.clipboard.writeText(setup.value.apiBaseUrl); if (version === workspace.sessionVersion) copyStatus.value = 'API address copied.' }
  catch { if (version === workspace.sessionVersion) copyStatus.value = 'Could not copy. Select the address to copy it manually.' }
}
function date(value: string | null) { return value ? new Date(value).toLocaleString(locale.value === 'uk' ? 'uk-UA' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not used yet' }
function keyState(key: DeveloperCredential) { return key.revokedAt ? 'Revoked' : Date.parse(key.expiresAt) <= now.value ? 'Expired' : 'Active' }
function scopesLabel(key: DeveloperCredential) { return DEVELOPER_SCOPES.filter(scope => key.scopes.includes(scope.id)).map(scope => t(scope.label)).join(', ') }
</script>

<template>
  <div class="integrations-page">
    <header class="integrations-heading"><div><h1 id="integrations-title" tabindex="-1">{{ t('API & MCP') }}</h1><p>{{ t('Connect your tools to your Vela workspace.') }}</p></div><NuxtLink to="/help" class="integrations-docs">{{ t('Documentation') }} <ArrowUpRight :size="16" /></NuxtLink></header>
    <nav class="integration-tabs" :aria-label="t('Integration settings')"><NuxtLink to="/integrations" :aria-current="tab === 'api' ? 'page' : undefined"><KeyRound :size="17" /> {{ t('API keys') }}</NuxtLink><NuxtLink to="/integrations?tab=mcp" :aria-current="tab === 'mcp' ? 'page' : undefined"><Plug :size="17" /> {{ t('MCP setup') }}</NuxtLink></nav>
    <div v-if="!workspace.live" class="integration-notice"><strong>{{ t('Sign in to manage integrations') }}</strong><p>{{ t('This canvas demo cannot create API keys. Open your signed-in Vela workspace to connect a client.') }}</p><NuxtLink to="/help/getting-started">{{ t('Read the setup guide') }}</NuxtLink></div>
    <div v-else-if="unavailable" class="integration-notice"><strong>{{ t('Developer API is not enabled here') }}</strong><p>{{ t('Key management is available in a configured local development workspace. The public API and hosted MCP are not released yet.') }}</p><NuxtLink to="/help/getting-started">{{ t('Check the setup requirements') }}</NuxtLink><VButton size="sm" :disabled="loading || busy" @click="client.load">{{ t('Check again') }}</VButton></div>
    <p v-else-if="loading && !metadataLoaded" class="integration-status" role="status">{{ t('Loading your integration settings…') }}</p>
    <div v-if="error && !unavailable" id="integration-error" tabindex="-1" class="integration-notice error-notice" role="alert"><p>{{ t(error) }}</p><VButton v-if="!showCreate" size="sm" :disabled="loading || busy" @click="client.load">{{ t('Refresh settings') }}</VButton></div>
    <div v-if="outcomeUnknown" id="credential-recovery" tabindex="-1" class="integration-notice"><strong>{{ t('Check your keys before creating another') }}</strong><p>{{ t('The creation response was lost. A key may already exist. Refresh the list, review the newest entry and revoke any key whose secret you did not receive.') }}</p><div class="notice-actions"><VButton :disabled="loading || busy" @click="client.load">{{ t('Refresh key list') }}</VButton><VButton :disabled="!reconciliationReady || loading || busy" @click="client.acknowledgeUnknown">{{ t('I’ve reviewed my keys') }}</VButton><NuxtLink v-if="tab === 'mcp'" to="/integrations">{{ t('Review API keys') }}</NuxtLink></div></div>
    <div v-if="tab === 'mcp' && setupError" class="integration-notice" role="alert"><strong>{{ t('MCP configuration is temporarily unavailable') }}</strong><p>{{ setupError }} {{ t('You can still manage your API keys.') }}</p><VButton :disabled="loading || busy" @click="client.load">{{ t('Retry MCP setup') }}</VButton></div>
    <div v-if="tab === 'mcp' && metadataLoaded && (activeKeys >= 10 || credentials.length >= 100)" class="integration-notice"><p>{{ credentials.length >= 100 ? t('The key history limit has been reached. Contact your workspace operator before creating another key.') : t('All 10 active key slots are in use. Revoke an unused key before creating this connection.') }}</p><NuxtLink to="/integrations">{{ t('Manage API keys') }}</NuxtLink></div>
    <CredentialReveal v-if="revealed" :key="revealed.credential.id" :created="revealed" @dismiss="client.dismissSecret" />
    <section v-if="tab === 'api'" class="api-settings" aria-labelledby="keys-title">
      <div v-if="setup" class="endpoint-row"><div><span>{{ t('Local API base URL') }}</span><code>{{ setup.apiBaseUrl }}</code></div><button type="button" :aria-label="t('Copy API base URL')" @click="copyEndpoint"><Copy :size="17" /></button></div><p v-if="copyStatus" class="integration-status" role="status">{{ t(copyStatus) }}</p>
      <div class="keys-heading"><div><h2 id="keys-title" tabindex="-1">{{ t('Your API keys') }}</h2><p>{{ t('Read access and price estimates. No token spending.') }}</p></div><div class="key-actions"><VButton v-if="metadataLoaded" variant="ghost" :disabled="loading || busy" :aria-label="t('Refresh API keys')" @click="client.load"><RefreshCw :size="16" /></VButton><VButton variant="primary" :disabled="!canCreate" @click="openCreate()"><Plus :size="16" /> {{ t('Create key') }}</VButton></div></div>
      <p v-if="metadataLoaded" class="key-limit">{{ activeKeys }} {{ t('of 10 active keys · Revoke a key to stop its future requests.') }}</p>
      <p v-if="metadataLoaded && credentials.length >= 100" class="integration-status">{{ t('The key history limit has been reached. The workspace operator needs to review it before another key can be created.') }}</p>
      <p v-if="revealed" class="integration-status">{{ t('Save or configure the key above, then hide it before creating another.') }}</p>
      <div v-if="metadataLoaded && !credentials.length && !loading" class="keys-empty"><KeyRound :size="26" aria-hidden="true" /><h3>{{ t('No API keys yet') }}</h3><p>{{ t('Create a key for a script, an app or your AI assistant. Each key has its own permissions and expiry.') }}</p><button type="button" :disabled="!canCreate" @click="openCreate()">{{ t('Create your first key') }} <ArrowUpRight :size="15" /></button></div>
      <div v-if="credentials.length" class="keys-table-wrap"><table class="keys-table"><thead><tr><th scope="col">{{ t('Name & permissions') }}</th><th scope="col">{{ t('Status') }}</th><th scope="col">{{ t('Last API use') }}</th><th scope="col">{{ t('Expires') }}</th><th scope="col"><span class="sr-only">{{ t('Actions') }}</span></th></tr></thead><tbody><tr v-for="key in credentials" :key="key.id"><td><strong>{{ key.name }}</strong><small>{{ scopesLabel(key) }}</small><small>{{ t('Created') }} {{ date(key.createdAt) }}</small></td><td><span class="key-state" :class="{ active: keyState(key) === 'Active' }">{{ t(keyState(key)) }}</span></td><td>{{ date(key.lastUsedAt) }}</td><td>{{ date(key.expiresAt) }}</td><td><button v-if="!key.revokedAt" type="button" class="revoke-button" :disabled="busy || loading || !metadataLoaded" :aria-label="t('Revoke {name}', { name: key.name })" @click="openRevoke(key)">{{ t('Revoke') }}</button></td></tr></tbody></table></div>
      <p v-if="metadataLoaded" class="integration-footnote">{{ t('Only you can see your keys. The secret is returned once; Vela stores a hash. Last API use does not identify which client made the request.') }}</p>
    </section>
    <McpSetup v-else v-model="mcpClient" :setup="setup" :created="revealed" :disabled="!canCreate" @create="openCreate(true)" />
    <VModal v-model:open="showCreate" :title="t('Create API key')" initial-focus="credential-name" @close-auto-focus="restoreCreateFocus"><CredentialForm v-if="showCreate" :name="newName" :for-mcp="forMcp" :busy="busy" :error="error" @submit="create" @cancel="showCreate = false" /></VModal>
    <VModal v-model:open="revokeOpen" :title="t('Revoke this key?')" @close-auto-focus="restoreRevokeFocus"><p class="revoke-explanation">{{ revokeTarget?.name }} {{ t('will stop working for future requests. Any client using it will need a new key.') }}</p><p v-if="error" class="revoke-error" role="alert">{{ t(error) }}</p><div class="revoke-actions"><VButton :disabled="busy" @click="revokeTarget = null">{{ t('Cancel') }}</VButton><VButton variant="danger" :disabled="busy || !metadataLoaded" @click="revoke">{{ busy ? t('Revoking…') : t('Revoke key') }}</VButton></div></VModal>
  </div>
</template>

<style scoped>
.integrations-page { width: min(1100px, 100%); min-width: 0; overflow-wrap: anywhere; margin-inline: auto; padding: 44px 48px 72px; }
.integrations-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px 24px; }
.integrations-heading > div, .keys-heading > div { min-width: 0; }
.integrations-heading h1 { font-size: 30px; font-weight: 500; letter-spacing: -.035em; }
.integrations-heading p { color: var(--ink-2); font-size: 14px; margin-top: 8px; }
.integrations-docs { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; color: var(--ink-2); font-size: 13px; }
.integrations-docs:hover { color: var(--ink); }
.integration-tabs { display: flex; flex-wrap: wrap; gap: 0 24px; border-bottom: 1px solid var(--line); margin-block: 32px; }
.integration-tabs a { display: inline-flex; align-items: center; gap: 8px; padding-block: 15px; border-bottom: 2px solid transparent; color: var(--ink-3); font-size: 14px; }
.integration-tabs a[aria-current='page'] { border-color: var(--edge-output); color: var(--ink); }
.integration-tabs svg, .integrations-docs svg { flex-shrink: 0; }
.integration-notice { padding: 20px; border: 1px solid var(--line-strong); border-radius: var(--radius-control); background: var(--surface); margin-bottom: 24px; font-size: 13px; line-height: 1.75; }
.integration-notice strong { font-weight: 500; }
.integration-notice p { color: var(--ink-2); margin-block: 5px 12px; }
.integration-notice a { display: inline-flex; align-items: center; min-height: 44px; margin-right: 16px; text-decoration: underline; text-underline-offset: 4px; }
.error-notice { border-left: 2px solid var(--danger); }
.notice-actions { display: flex; flex-wrap: wrap; gap: 10px; }
.integration-status { color: var(--ink-2); font-size: 13px; line-height: 1.7; margin-block: 16px; }
.endpoint-row { display: flex; justify-content: space-between; align-items: center; gap: 16px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-control); padding: 18px 20px; margin-bottom: 32px; }
.endpoint-row > div { min-width: 0; }
.endpoint-row span { display: block; font-size: 12px; color: var(--ink-3); margin-bottom: 6px; }
.endpoint-row code { font-size: 13px; overflow-wrap: anywhere; }
.endpoint-row button { width: 44px; height: 44px; display: grid; place-items: center; color: var(--ink-2); flex-shrink: 0; }
.keys-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px 24px; }
.keys-heading h2 { font-size: 19px; font-weight: 500; }
.keys-heading p { font-size: 13px; color: var(--ink-2); margin-top: 6px; }
.key-actions { display: flex; flex-wrap: wrap; gap: 8px; max-width: 100%; }
.key-limit { font-size: 12px; color: var(--ink-3); margin-block: 20px; }
.keys-empty { margin-top: 24px; border: 1px solid var(--line); border-radius: var(--radius-control); padding: 42px; text-align: center; }
.keys-empty > svg { margin: 0 auto 14px; color: var(--ink-3); }
.keys-empty h3 { font-size: 16px; font-weight: 500; }
.keys-empty p { color: var(--ink-2); font-size: 13px; line-height: 1.75; max-width: 45ch; margin: 12px auto; }
.keys-empty button { display: inline-flex; align-items: center; gap: 7px; min-height: 44px; font-size: 13px; text-decoration: underline; text-underline-offset: 4px; }
.keys-empty button:disabled { opacity: .5; cursor: default; }
.keys-table-wrap { overflow-x: auto; margin-top: 24px; border-top: 1px solid var(--line); }
.keys-table { width: 100%; border-collapse: collapse; text-align: left; font-size: 12px; line-height: 1.6; }
.keys-table th { color: var(--ink-3); font-weight: 400; padding: 16px 14px; white-space: nowrap; }
.keys-table td { padding: 18px 14px; color: var(--ink-2); border-top: 1px solid var(--line); vertical-align: top; min-width: 110px; }
.keys-table td:first-child { min-width: 190px; max-width: 320px; }
.keys-table strong { display: block; color: var(--ink); font-weight: 500; font-size: 14px; overflow-wrap: anywhere; }
.keys-table small { display: block; font-size: 11px; margin-top: 5px; color: var(--ink-3); }
.key-state { display: inline-block; padding: 2px 8px; border: 1px solid var(--line-strong); border-radius: 5px; }
.key-state.active { color: var(--sage-ink, #a7c4ae); }
.revoke-button { color: var(--ink-2); min-height: 34px; text-decoration: underline; text-underline-offset: 4px; }
.revoke-button:hover { color: var(--danger); }
.revoke-button:disabled { opacity: .4; }
.integration-footnote { color: var(--ink-3); font-size: 12px; line-height: 1.8; margin-top: 24px; }
.revoke-explanation { color: var(--ink-2); font-size: 14px; line-height: 1.7; overflow-wrap: anywhere; }
.revoke-actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: flex-end; margin-top: 24px; }
.revoke-error { color: var(--danger); font-size: 13px; margin-top: 12px; }
@media (max-width: 900px) { .integrations-page { padding: 32px 24px 56px; } }
@media (max-width: 600px) { .integrations-page { padding: 28px 18px; } .integrations-heading { align-items: flex-start; flex-direction: column; gap: 8px; } .keys-heading { align-items: flex-start; flex-direction: column; gap: 18px; } .keys-empty { padding: 28px 18px; } }
</style>
