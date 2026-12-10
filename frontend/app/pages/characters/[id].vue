<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import CharacterBuilder from '~/features/characters/CharacterBuilder.vue'
import IdentityVerificationPanel from '~/features/identity/IdentityVerificationPanel.vue'
import { useCharactersStore } from '~/stores/characters'
import { useIdentityStore } from '~/stores/identity'
import { useLocale } from '~/shared/i18n/useLocale'
import '~/assets/css/characters.css'
const route = useRoute()
const characters = useCharactersStore()
const identity = useIdentityStore()
const { t } = useLocale()
const character = computed(() => characters.find(String(route.params.id)))
const needsVerification = computed(() => !!character.value && character.value.kind !== 'ai' && !identity.canCreateReal)
</script>
<template>
  <div v-if="needsVerification" class="character-page">
    <div class="character-verification-gate">
      <NuxtLink :to="{ path: '/characters', query: route.query }" class="gate-back"><ArrowLeft class="size-4" />{{ t('Characters') }}</NuxtLink>
      <h1>{{ character?.name || t('Real person') }}</h1>
      <IdentityVerificationPanel />
    </div>
  </div>
  <CharacterBuilder v-else :key="String(route.params.id)" :id="String(route.params.id)" />
</template>
<style scoped>
.character-verification-gate { max-width: 860px; margin: 0 auto; padding: clamp(24px, 5vw, 64px) 0; }
.gate-back { display: inline-flex; align-items: center; gap: 8px; min-height: 36px; font-size: 12px; color: var(--ink-2); }
.character-verification-gate h1 { margin: 24px 0; font-size: 30px; font-weight: 550; overflow-wrap: anywhere; }
</style>
