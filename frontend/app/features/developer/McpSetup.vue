<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { Copy, Download, ArrowUpRight, Plus } from 'lucide-vue-next'
import VButton from '~/shared/ui/VButton.vue'
import type { CreatedCredential, DeveloperSetup } from '~/entities/developer/types'
import { MCP_CLIENTS, mcpConfiguration, type McpClient } from '~/entities/developer/configuration'
const props = defineProps<{ setup: DeveloperSetup | null; created: CreatedCredential | null; disabled: boolean }>()
const emit = defineEmits<{ create: [] }>()
const client = defineModel<McpClient>({ required: true })
const choice = computed(() => MCP_CLIENTS.find(option => option.id === client.value)!)
const configuration = computed(() => props.setup && props.created ? mcpConfiguration(props.setup, props.created.token, client.value) : '')
const preview = computed(() => props.created ? configuration.value.replaceAll(props.created.token, 'YOUR_PRIVATE_VELA_KEY') : '')
const status = shallowRef('')
let active = true
onBeforeUnmount(() => { active = false })
watch([() => props.created?.token, client], () => { status.value = '' })
async function copy() {
  if (!configuration.value) return
  const content = configuration.value
  try { await navigator.clipboard.writeText(content); if (active && configuration.value === content) status.value = 'Private configuration copied.' }
  catch { if (active && configuration.value === content) status.value = 'Could not copy. Download the configuration instead.' }
}
function download() {
  if (!configuration.value) return
  const url = URL.createObjectURL(new Blob([configuration.value], { type: 'text/plain;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = choice.value.file
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  status.value = 'Private configuration prepared for download. Save it where only you can access it.'
}
</script>

<template>
  <section class="mcp-setup" aria-labelledby="mcp-heading">
    <header><h2 id="mcp-heading">{{ t('Bring your workspace to your assistant') }}</h2><p>{{ t('Vela fills in your local server address, adapter and key. You choose where to connect it.') }}</p></header>
    <fieldset class="client-picker"><legend>{{ t('1. Choose your client') }}</legend><label v-for="option in MCP_CLIENTS" :key="option.id" :class="{ selected: client === option.id }"><input v-model="client" type="radio" name="mcp-client" :value="option.id" /><span>{{ option.label }}<small>{{ option.id === 'claude' ? t('Local desktop configuration') : t('Local MCP settings · TOML') }}</small></span></label></fieldset>
    <section class="mcp-step" aria-labelledby="mcp-config-heading"><h3 id="mcp-config-heading">{{ t('2. Prepare your configuration') }}</h3>
      <template v-if="!created"><p>{{ t('Create a dedicated key for this client. Review its permissions and expiry before confirming.') }}</p><VButton variant="primary" :disabled="disabled || !setup" @click="emit('create')"><Plus :size="16" /> {{ t('Create connection key') }}</VButton><p class="mcp-detail">{{ t('Existing keys keep working, but their secrets cannot be retrieved. A separate key lets you revoke this client independently.') }}</p></template>
      <template v-else-if="setup">
        <p>{{ t('Configuration ready for') }} <strong>{{ choice.label }}</strong>{{ t('. The preview below hides your key.') }}</p>
        <div class="configuration"><div class="configuration-title"><span>{{ choice.file }}</span><span>{{ t('stdio') }}</span></div><pre tabindex="0" :aria-label="t('{name} configuration preview with hidden secret', { name: choice.label })"><code>{{ preview }}</code></pre></div>
        <p class="mcp-secret-note">{{ t('Copy and download include your API key in plain text. Keep the file private and out of shared folders and source control.') }}</p>
        <div class="mcp-actions"><VButton :disabled="!configuration" @click="copy"><Copy :size="15" /> {{ t('Copy config') }}</VButton><VButton :disabled="!configuration" @click="download"><Download :size="15" /> {{ t('Download config') }}</VButton></div>
        <p v-if="status" class="mcp-detail" role="status">{{ t(status) }}</p>
      </template>
      <p v-else>{{ t('Your key is ready. Retry MCP setup to prepare the client configuration.') }}</p>
    </section>
    <section class="mcp-step" aria-labelledby="mcp-connect-heading"><h3 id="mcp-connect-heading">{{ t('3. Add Vela to') }} {{ choice.label }}</h3>
      <ol v-if="client === 'claude'"><li>{{ t('Open Claude Desktop → Settings → Developer → Edit Config.') }}</li><li>{{ t('Add the generated vela entry to mcpServers. Keep your other server entries.') }}</li><li>{{ t('Save the private configuration and restart Claude. Approve the Vela tools when prompted.') }}</li></ol>
      <ol v-else><li>{{ t('Open the local MCP settings in your supported ChatGPT desktop or Codex client.') }}</li><li>{{ t('Add the generated mcp_servers.vela section to config.toml, or enter its command, args and environment in the STDIO form. Keep your other server entries.') }}</li><li>{{ t('Save and reconnect. Availability depends on your client and version.') }}</li></ol>
      <p class="mcp-detail">{{ t('Keep Vela running on this computer. Ask your assistant to list your Vela projects to check the connection. The API test above checks the key; it does not confirm the external client is connected.') }}</p>
      <NuxtLink to="/help/mcp" class="mcp-guide">{{ t('Detailed setup guide') }} <ArrowUpRight :size="15" /></NuxtLink>
    </section>
    <aside class="mcp-boundary"><strong>{{ t('Local connection') }}</strong><p>{{ t('This setup reads workspace metadata and quotes prices. Web connectors and OAuth account linking need a hosted Vela endpoint; they are not available yet.') }}</p></aside>
  </section>
</template>

<style scoped>
.mcp-setup { min-width: 0; max-width: 780px; overflow-wrap: anywhere; }
.mcp-setup h2 { font-size: 22px; font-weight: 500; letter-spacing: -.025em; line-height: 1.4; }
.mcp-setup header p, .mcp-step > p { color: var(--ink-2); font-size: 14px; line-height: 1.75; margin-block: 12px 18px; }
.client-picker { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 30px; min-width: 0; }
.client-picker legend { font-size: 14px; font-weight: 500; margin-bottom: 16px; }
.client-picker label { display: flex; align-items: center; gap: 14px; min-width: 0; flex: 1 1 220px; padding: 18px; border: 1px solid var(--line-strong); border-radius: var(--radius-control); cursor: pointer; background: var(--surface); }
.client-picker label.selected { border-color: var(--edge-output); box-shadow: inset 0 0 0 1px var(--edge-output); }
.client-picker input { accent-color: var(--accent); width: 16px; height: 16px; flex-shrink: 0; }
.client-picker span { min-width: 0; font-size: 14px; }
.client-picker small { display: block; margin-top: 5px; color: var(--ink-3); font-size: 12px; }
.mcp-step { padding-top: 30px; margin-top: 30px; border-top: 1px solid var(--line); }
.mcp-step h3 { font-size: 14px; font-weight: 500; }
.mcp-step ol { margin: 18px 0; padding-left: 20px; list-style: decimal; color: var(--ink-2); font-size: 14px; line-height: 1.85; }
.mcp-step li + li { margin-top: 10px; }
.mcp-detail, .mcp-secret-note { font-size: 12px !important; line-height: 1.75; color: var(--ink-3); margin-top: 16px; }
.mcp-secret-note { color: var(--ink-2); }
.configuration { border: 1px solid var(--line-strong); border-radius: var(--radius-control); overflow: hidden; background: var(--canvas); }
.configuration-title { display: flex; flex-wrap: wrap; gap: 4px 12px; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid var(--line); color: var(--ink-3); font-size: 12px; }
.configuration pre { padding: 20px; overflow-x: auto; font: 12px/1.8 'SFMono-Regular', Consolas, monospace; color: var(--ink-2); }
.mcp-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
.mcp-guide { display: inline-flex; gap: 8px; align-items: center; min-height: 44px; font-size: 13px; text-decoration: underline; text-underline-offset: 4px; }
.mcp-guide:hover { color: var(--accent); }
.mcp-guide svg { flex-shrink: 0; }
.mcp-boundary { margin-top: 32px; border-left: 2px solid var(--edge-output); padding: 8px 18px; font-size: 12px; line-height: 1.8; color: var(--ink-3); }
.mcp-boundary strong { font-weight: 500; color: var(--ink-2); }
.mcp-boundary p { margin-top: 6px; }
</style>
