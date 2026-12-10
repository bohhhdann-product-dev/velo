<script setup lang="ts">
import { useLocale } from '~/shared/i18n/useLocale'
const { t, locale } = useLocale()

import VelaBrand from '~/shared/ui/VelaBrand.vue'
import RecoveryNotice from './RecoveryNotice.vue'
import { createDraftRecovery, type RecoveryDraft } from '~/shared/persistence/recovery'
import { UserButton } from '@clerk/nuxt/components'
import StudioEntrance from '~/features/marketing/StudioEntrance.vue'
import LegalAcceptance from '~/features/legal/LegalAcceptance.vue'
import type { LegalAcceptanceStatus } from '~/entities/legal/acceptance'
import { useAuth } from '@clerk/nuxt/composables'
import { useWorkspaceStore } from '~/stores/workspace'
import { useStudioStore } from '~/stores/studio'
import { useCharactersStore } from '~/stores/characters'
import type { LibraryItem, Project, Generation } from '~/entities/studio/types'
import type { GenerationCapabilities } from '~/entities/studio/generation'
import type { Character } from '~/entities/character/types'
const { isLoaded, isSignedIn, userId, sessionId, getToken } = useAuth()
const workspace = useWorkspaceStore()
const studio = useStudioStore()
const characters = useCharactersStore()
const recovery = createDraftRecovery()
const recoverable = ref<RecoveryDraft[]>([])
let confirmedUser: string | null = null
const ready = shallowRef(false)
const legalStatus = shallowRef<LegalAcceptanceStatus | null>(null)
const legalNotice = shallowRef('')
const error = shallowRef('')
const authTimedOut = shallowRef(false)
let authTimer: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  authTimer = setTimeout(() => {
    if (!isLoaded.value) authTimedOut.value = true
  }, 15000)
})
function retryAuth() {
  window.location.reload()
}
const unsaved = computed(() =>
  [...Object.values(studio.saveStates), ...Object.values(characters.saveStates)].some(
    (state) => state.status !== 'saved',
  ),
)
function guardUnload(event: BeforeUnloadEvent) {
  if (!unsaved.value) return
  event.preventDefault()
  event.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', guardUnload))
let epoch = 0
async function load() {
  const current = ++epoch
  ready.value = false
  legalStatus.value = null
  error.value = ''
  if (isLoaded.value) {
    const nextUser = isSignedIn.value ? (userId.value ?? null) : null
    if (confirmedUser !== nextUser) {
      if (confirmedUser) recovery.clearUser(confirmedUser)
      legalNotice.value = ''
    }
    confirmedUser = nextUser
  }
  recoverable.value = []
  workspace.disconnect()
  studio.resetPrivate()
  characters.resetPrivate()
  if (!isLoaded.value || !isSignedIn.value || !userId.value) return
  workspace.connect(userId.value, () => getToken.value())
  try {
    const acceptance = await workspace.request<LegalAcceptanceStatus>('/api/legal/acceptance')
    if (current !== epoch) return
    legalStatus.value = acceptance
    if (acceptance.required) return
    // Do not request private workspace data until the current legal release is acknowledged.
    const [bootstrap, assets, people] = await Promise.all([
      workspace.request<{
        user: { id: string }
        projects: Project[]
        generations: Generation[]
        generation: GenerationCapabilities
        generationEnabled: boolean
      }>('/api/bootstrap'),
      workspace.request<{ assets: LibraryItem[] }>('/api/assets'),
      workspace.request<{ characters: Character[] }>('/api/characters'),
    ])
    if (current !== epoch) return
    if (bootstrap.user.id !== userId.value)
      throw new Error('The workspace account does not match your session.')
    recoverable.value = recovery.list(userId.value!)
    studio.hydrateLive(
      bootstrap.projects,
      assets.assets,
      bootstrap.generations,
      bootstrap.generation,
    )
    characters.hydrateLive(people.characters)
    legalNotice.value = ''
    ready.value = true
  } catch (cause) {
    if (current === epoch)
      error.value =
        cause instanceof Error ? cause.message : 'Could not open your workspace.'
  }
}
function refreshLegal() {
  legalNotice.value = 'The documents have changed. Review the latest version and select the checkbox again.'
  void load()
}
watch([isLoaded, isSignedIn, userId, sessionId], load, {
  immediate: true,
  flush: 'sync',
})
onBeforeUnmount(() => {
  clearTimeout(authTimer)
  window.removeEventListener('beforeunload', guardUnload)
  ++epoch
  workspace.disconnect()
  studio.resetPrivate()
  characters.resetPrivate()
})
</script>
<template>
  <div v-if="authTimedOut && !isLoaded" class="workspace-gate vela-public entrance-loading">
    <p role="alert">
      {{ t('Sign-in is taking longer than expected. Check your connection and try again.') }}
    </p>
    <button class="gate-retry" @click="retryAuth">{{ t('Try again') }}</button>
    <NuxtLink to="/" class="public-link">{{ t('Back to Vela') }}</NuxtLink>
  </div>
  <div
    v-else-if="!isLoaded"
    class="workspace-gate vela-public entrance-loading"
    role="status"
  >
    <VelaBrand />
    <p>{{ t('Opening your studio…') }}</p>
  </div>
  <StudioEntrance v-else-if="!isSignedIn" />
  <div v-else-if="error" class="workspace-gate">
    <h1>{{ t('We couldn’t open your workspace') }}</h1>
    <p role="alert">{{ t(error) }}</p>
    <button class="gate-retry" @click="load">{{ t('Try again') }}</button>
    <UserButton />
  </div>
  <div v-else-if="legalStatus?.required" class="workspace-gate acceptance-gate">
    <LegalAcceptance :key="workspace.sessionVersion" :status="legalStatus" :notice="legalNotice" @accepted="load" @stale="refreshLegal" />
    <div class="gate-account"><span>{{ t('Signed-in account') }}</span><UserButton /></div>
  </div>
  <div v-else-if="!ready" class="workspace-gate" role="status">{{ t('Loading your workspace…') }}</div>
  <template v-else>
    <slot :key="userId" />
    <RecoveryNotice
      :drafts="recoverable"
      @handled="(key) => (recoverable = recoverable.filter((draft) => draft.key !== key))"
      @refresh="recoverable = recovery.list(userId!)"
    />
  </template>
</template>
<style scoped>
.workspace-gate {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  gap: 18px;
  align-items: center;
  justify-content: center;
  padding: 32px;
  color: var(--ink-2);
  font-size: 14px;
}
.gate-retry {
  padding: 9px 18px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
}
.entrance-loading {
  background: var(--canvas);
  color: var(--ink-2);
}
.entrance-loading .gate-retry {
  border-color: var(--line-strong);
}
.acceptance-gate { gap: 24px; background: var(--canvas); padding-block: 48px; }
.gate-account { display: flex; align-items: center; gap: 10px; color: var(--ink-3); font-size: 12px; }
@media (max-width: 540px) { .acceptance-gate { padding: 28px 22px; } }
</style>
