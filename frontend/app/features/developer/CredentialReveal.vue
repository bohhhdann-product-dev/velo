<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import { Copy, Eye, EyeOff, KeyRound, Check } from 'lucide-vue-next'
import VButton from '~/shared/ui/VButton.vue'
import type { CreatedCredential } from '~/entities/developer/types'
import { credentialTestPath, testCredentialAccess } from '~/entities/developer/configuration'
const props = defineProps<{ created: CreatedCredential }>()
const emit = defineEmits<{ dismiss: [] }>()
const visible = shallowRef(false)
const copyStatus = shallowRef('')
const testStatus = shallowRef('')
const testing = shallowRef(false)
const testPassed = shallowRef(false)
const canTest = computed(() => Boolean(credentialTestPath(props.created)))
let active = true
let request: AbortController | undefined
onBeforeUnmount(() => { active = false; request?.abort() })
async function copyKey() {
  const token = props.created.token
  try { await navigator.clipboard.writeText(token); if (active) copyStatus.value = 'Key copied.' }
  catch { if (active) copyStatus.value = 'Could not copy. Reveal the key and copy it manually.' }
}
async function testAccess() {
  if (testing.value || !canTest.value) return
  request = new AbortController()
  const current = request
  const timeout = setTimeout(() => current.abort(), 10000)
  testing.value = true
  testStatus.value = ''
  testPassed.value = false
  try {
    await testCredentialAccess(props.created, current.signal)
    if (active) { testPassed.value = true; testStatus.value = 'API access verified. Connect your assistant using the MCP setup tab.' }
  } catch (cause) {
    if (active) testStatus.value = current.signal.aborted ? 'The request timed out. Try again.' : cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Could not reach the API. Check your connection.'
  } finally { clearTimeout(timeout); if (active) testing.value = false }
}
</script>

<template>
  <section class="key-reveal" aria-labelledby="key-created-title">
    <header><KeyRound :size="18" aria-hidden="true" /><h2 id="key-created-title" tabindex="-1">{{ created.credential.name }} {{ t('is ready') }}</h2></header>
    <p>{{ t('Save this key now. It is shown only here and will disappear when you leave this page. Closing this notice does not revoke it.') }}</p>
    <div class="secret-field"><input :type="visible ? 'text' : 'password'" :value="created.token" readonly autocomplete="off" :aria-label="t('New API key')" spellcheck="false" data-gramm="false" /><button type="button" :aria-label="visible ? t('Hide key') : t('Reveal key')" @click="visible = !visible"><EyeOff v-if="visible" :size="17" /><Eye v-else :size="17" /></button><button type="button" :aria-label="t('Copy API key')" @click="copyKey"><Copy :size="17" /></button></div>
    <p v-if="copyStatus" class="key-status" role="status">{{ t(copyStatus) }}</p>
    <div class="reveal-actions"><VButton v-if="canTest" :disabled="testing" @click="testAccess"><Check v-if="testPassed" :size="15" />{{ testing ? t('Testing…') : t('Test API access') }}</VButton><VButton variant="ghost" @click="emit('dismiss')">{{ t('Done — hide key') }}</VButton></div>
    <p v-if="testStatus" class="key-status" role="status">{{ t(testStatus) }}</p>
  </section>
</template>

<style scoped>
.key-reveal { min-width: 0; overflow-wrap: anywhere; padding: 24px; background: var(--surface); border: 1px solid var(--line-strong); border-left: 3px solid var(--edge-output); border-radius: var(--radius-control); margin-block: 28px; }
.key-reveal header { display: flex; align-items: center; gap: 10px; }
.key-reveal header > svg { flex-shrink: 0; }
.key-reveal h2 { min-width: 0; font-size: 16px; font-weight: 500; overflow-wrap: anywhere; }
.key-reveal > p { color: var(--ink-2); font-size: 13px; line-height: 1.7; margin-top: 12px; }
.secret-field { display: flex; align-items: center; margin-top: 18px; background: var(--canvas); border: 1px solid var(--line-strong); border-radius: var(--radius-control); overflow: hidden; }
.secret-field input { min-width: 0; width: 100%; background: transparent; padding: 14px; outline: none; font: 12px 'SFMono-Regular', Consolas, monospace; }
.secret-field:focus-within { outline: 2px solid var(--edge-output); }
.secret-field button { display: grid; place-items: center; width: 44px; height: 44px; flex-shrink: 0; color: var(--ink-2); }
.secret-field button:hover { color: var(--ink); background: var(--surface-2); }
.reveal-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.key-status { font-size: 12px !important; }
@media (max-width: 600px) { .key-reveal { padding: 18px; } }
</style>
