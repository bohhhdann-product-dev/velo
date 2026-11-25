<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import VButton from '~/shared/ui/VButton.vue'
import { DEVELOPER_SCOPES, type CreateCredentialInput, type DeveloperScope } from '~/entities/developer/types'
const props = defineProps<{ name: string; forMcp: boolean; busy: boolean; error: string }>()
const emit = defineEmits<{ submit: [input: CreateCredentialInput]; cancel: [] }>()
const name = shallowRef(props.name)
const days = shallowRef(30)
const scopes = ref<DeveloperScope[]>(props.forMcp ? DEVELOPER_SCOPES.map(scope => scope.id) : ['models:read', 'projects:read'])
const valid = computed(() => Boolean(name.value.trim()) && name.value.trim().length <= 80 && scopes.value.length > 0)
function submit() {
  if (valid.value && !props.busy) emit('submit', { name: name.value.trim(), expiresInDays: days.value, scopes: [...scopes.value] })
}
</script>

<template>
  <form class="credential-form" @submit.prevent="submit">
    <p class="form-intro">{{ forMcp ? t('Give this assistant its own key. Vela will prepare its configuration after you create it.') : t('Give your integration a name and choose what it can read.') }}</p>
    <label class="form-field" for="credential-name">{{ t('Key name') }}<input id="credential-name" v-model="name" required maxlength="80" autocomplete="off" :disabled="busy" :placeholder="t('My integration')" /></label>
    <label class="form-field" for="credential-expiry">{{ t('Expires in') }}<select id="credential-expiry" v-model.number="days" :disabled="busy"><option :value="7">{{ t('7 days') }}</option><option :value="30">{{ t('30 days') }}</option><option :value="90">{{ t('90 days') }}</option></select></label>
    <fieldset class="scope-fields" :disabled="busy"><legend>{{ t('Permissions') }}</legend><label v-for="scope in DEVELOPER_SCOPES" :key="scope.id"><input v-model="scopes" type="checkbox" :value="scope.id" /><span><strong>{{ t(scope.label) }}</strong><small>{{ t(scope.description) }}</small></span></label></fieldset>
    <p class="form-note">{{ t('This key cannot generate media, spend tokens or change your projects. You can revoke it at any time.') }}</p>
    <p v-if="error" class="form-error" role="alert">{{ t(error) }}</p>
    <div class="form-actions"><VButton :disabled="busy" @click="emit('cancel')">{{ t('Cancel') }}</VButton><VButton type="submit" variant="primary" :disabled="!valid || busy">{{ busy ? t('Creating…') : t('Create key') }}</VButton></div>
  </form>
</template>

<style scoped>
.credential-form { display: grid; gap: 20px; min-width: 0; overflow-wrap: anywhere; }
.form-intro, .form-note { color: var(--ink-2); font-size: 13px; line-height: 1.7; }
.form-field { display: grid; gap: 8px; font-size: 13px; }
.form-field input, .form-field select { width: 100%; min-width: 0; min-height: 44px; border: 1px solid var(--line-strong); border-radius: var(--radius-control); background: var(--canvas); padding: 10px 12px; color: var(--ink); }
.scope-fields { min-width: 0; }
.scope-fields legend { font-size: 13px; margin-bottom: 12px; }
.scope-fields label { display: flex; align-items: flex-start; gap: 12px; padding-block: 9px; cursor: pointer; }
.scope-fields input { margin-top: 3px; accent-color: var(--accent); width: 16px; height: 16px; flex-shrink: 0; }
.scope-fields label > span { min-width: 0; }
.scope-fields strong { display: block; font-size: 13px; font-weight: 500; }
.scope-fields small { display: block; font-size: 12px; color: var(--ink-3); margin-top: 3px; line-height: 1.5; }
.form-note { border-top: 1px solid var(--line); padding-top: 16px; font-size: 12px; }
.form-error { color: var(--danger); font-size: 13px; line-height: 1.6; }
.form-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; }
</style>
