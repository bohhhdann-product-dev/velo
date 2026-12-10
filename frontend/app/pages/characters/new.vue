<script setup lang="ts">
import { ArrowLeft, ArrowRight, ScanFace, Sparkles, Check, LoaderCircle } from 'lucide-vue-next'
import { useCharactersStore } from '~/stores/characters'
import { useIdentityStore } from '~/stores/identity'
import { useLocale } from '~/shared/i18n/useLocale'
import IdentityVerificationPanel from '~/features/identity/IdentityVerificationPanel.vue'
import VButton from '~/shared/ui/VButton.vue'
import '~/assets/css/characters.css'
const { t } = useLocale()
const route = useRoute()
const characters = useCharactersStore()
const identity = useIdentityStore()
const kind = shallowRef<'ai' | 'real' | null>(characters.pendingCreateKind() ?? null)
const declaration = shallowRef(false)
const pending = shallowRef(false)
const error = shallowRef('')
const createdId = shallowRef<string | null>(null)
const lockedKind = computed(() => characters.pendingCreateKind())
const ready = computed(() => !pending.value && (kind.value === 'ai' ? declaration.value : kind.value === 'real' && identity.canCreateReal))
function choose(value: 'ai' | 'real') {
  if (pending.value || (lockedKind.value && lockedKind.value !== value) || createdId.value) return
  kind.value = value
  error.value = ''
}
async function create() {
  if (!ready.value) return
  pending.value = true
  error.value = ''
  try {
    const character = createdId.value ? characters.find(createdId.value) : await characters.createAsync('character:create', {
      kind: kind.value!, aiDeclarationAccepted: kind.value === 'ai' && declaration.value,
    })
    if (!character) throw new Error('Could not create character.')
    createdId.value = character.id
    await navigateTo({ path: `/characters/${character.id}`, query: route.query })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not create character.'
  } finally { pending.value = false }
}
</script>
<template>
  <div class="character-page">
    <div class="character-create">
      <NuxtLink :to="{ path: '/characters', query: route.query }" class="create-back"><ArrowLeft class="size-4" />{{ t('Characters') }}</NuxtLink>
      <header class="create-heading"><h1>{{ t('Who are you creating?') }}</h1><p>{{ t('Choose how your character starts. You can create more characters later.') }}</p></header>
      <fieldset class="kind-options" :disabled="pending" :aria-label="t('Character type')">
        <button type="button" class="kind-card" :class="{ selected: kind === 'ai' }" :aria-pressed="kind === 'ai'" :disabled="!!createdId || !!lockedKind && lockedKind !== 'ai'" @click="choose('ai')">
          <div class="kind-card-top"><Sparkles /><Check v-if="kind === 'ai'" class="kind-check" /></div>
          <strong>{{ t('AI character') }}</strong><span>{{ t('A fictional identity built from AI-created reference images.') }}</span><small>{{ t('No identity verification needed') }}</small>
        </button>
        <button type="button" class="kind-card" :class="{ selected: kind === 'real' }" :aria-pressed="kind === 'real'" :disabled="!!createdId || !!lockedKind && lockedKind !== 'real'" @click="choose('real')">
          <div class="kind-card-top"><ScanFace /><Check v-if="kind === 'real'" class="kind-check" /></div>
          <strong>{{ t('Real person') }}</strong><span>{{ t('Your own appearance, built from your portrait and body photos.') }}</span><small>{{ t('One verification for your account') }}</small>
        </button>
      </fieldset>
      <section v-if="kind === 'ai'" class="ai-declaration" aria-labelledby="ai-declaration-title">
        <h2 id="ai-declaration-title">{{ t('Bring your AI-created references') }}</h2>
        <p>{{ t('Next, add portrait and full-body images of your fictional character. This option does not verify an image as synthetic.') }}</p>
        <label><input v-model="declaration" type="checkbox" :disabled="pending || !!createdId" /><span>{{ t('This character and its reference images are AI-created and do not represent a real person.') }}</span></label>
      </section>
      <IdentityVerificationPanel v-else-if="kind === 'real'" />
      <p v-if="error" role="alert" class="create-error">{{ t(error) }}</p>
      <p v-if="lockedKind && !pending" role="status" class="create-notice">{{ t('The previous creation is not confirmed yet. Retry the same choice to recover it safely.') }}</p>
      <footer v-if="kind" class="create-actions"><p>{{ t('The character type is kept with its references and cannot be switched later.') }}</p><VButton variant="primary" :disabled="!ready" :aria-busy="pending || undefined" @click="create"><LoaderCircle v-if="pending" class="size-4 animate-spin" />{{ createdId ? t('Open character') : lockedKind ? t('Retry') : t('Continue') }}<ArrowRight v-if="!pending" class="size-4" /></VButton></footer>
    </div>
  </div>
</template>
<style scoped>
.character-create { max-width: 860px; margin: 0 auto; padding: clamp(24px, 5vw, 64px) 0; }
.create-back { display: inline-flex; align-items: center; gap: 8px; min-height: 36px; color: var(--ink-2); font-size: 12px; }
.create-back:hover { color: var(--ink); }
.create-heading { margin: 25px 0 30px; }
.create-heading h1 { font-size: clamp(28px, 3vw, 38px); line-height: 1.15; letter-spacing: -1px; font-weight: 550; }
.create-heading p { color: var(--ink-2); line-height: 1.7; font-size: 14px; margin-top: 13px; }
.kind-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; padding: 0; border: 0; min-width: 0; margin: 0 0 24px; }
.kind-card { display: flex; flex-direction: column; align-items: flex-start; text-align: start; min-width: 0; padding: 24px; border: 1px solid var(--line); border-radius: 18px; background: var(--panel-bg); transition: border-color .15s, background .15s; }
.kind-card:hover:not(:disabled), .kind-card.selected { border-color: var(--sage-ink); background: var(--control-hover); }
.kind-card:focus-visible { outline: 2px solid var(--sage-ink); outline-offset: 4px; }
.kind-card:disabled { cursor: default; opacity: .65; }
.kind-card-top { display: flex; justify-content: space-between; width: 100%; color: var(--sage-ink); margin-bottom: 24px; }
.kind-card-top svg { width: 26px; height: 26px; stroke-width: 1.4; }
.kind-card-top .kind-check { width: 18px; height: 18px; }
.kind-card strong { font-size: 19px; font-weight: 550; }
.kind-card span { color: var(--ink-2); line-height: 1.7; font-size: 13px; margin-top: 10px; }
.kind-card small { color: var(--sage-ink); font-size: 11px; margin-top: 22px; }
.ai-declaration { border: 1px solid var(--line); border-radius: 18px; padding: 26px; background: var(--panel-bg); }
.ai-declaration h2 { font-size: 21px; font-weight: 550; letter-spacing: -.4px; }
.ai-declaration p, .ai-declaration label { font-size: 13px; line-height: 1.7; color: var(--ink-2); }
.ai-declaration p { margin: 12px 0 20px; }
.ai-declaration label { display: flex; gap: 12px; align-items: flex-start; cursor: pointer; }
.ai-declaration input { margin-top: 4px; width: 18px; height: 18px; flex: 0 0 auto; accent-color: var(--sage-ink); }
.create-actions { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 20px; margin-top: 26px; }
.create-actions p { max-width: 450px; font-size: 12px; color: var(--ink-3); line-height: 1.6; }
.create-actions > button { min-width: 142px; }
.create-error, .create-notice { margin-top: 18px; font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
.create-error { color: var(--error-ink); }
.create-notice { color: var(--ink-2); }
@media (max-width: 600px) { .kind-options { grid-template-columns: 1fr; } .kind-card { padding: 20px; } .kind-card-top { margin-bottom: 15px; } .create-actions > button { width: 100%; } }
</style>
