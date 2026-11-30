<script setup lang="ts">
import {
  ChevronLeft,
  Folder,
  Heart,
  Images,
  LayoutGrid,
  Plus,
  Trash2,
  UsersRound,
  GraduationCap,
  Plug,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useMediaQuery } from '@vueuse/core'
import SidebarFlyout from '~/features/workspace/SidebarFlyout.vue'
import { useCharactersStore } from '~/stores/characters'
import DisplayPreferences from '~/shared/preferences/DisplayPreferences.vue'
import { useLocale } from '~/shared/i18n/useLocale'
import VelaBrand from '~/shared/ui/VelaBrand.vue'
import AccountProfile from '~/features/workspace/AccountProfile.vue'
import TokenBalance from '~/features/billing/TokenBalance.vue'
import { useStudioStore } from '~/stores/studio'
import { ApiError } from '~/shared/api/workspace'
const { t } = useLocale()
const studio = useStudioStore()
const route = useRoute()
const collapsed = shallowRef(false)
const narrow = useMediaQuery('(max-width: 960px)')
const compact = computed(() => collapsed.value || narrow.value)
const activeFlyout = shallowRef<string | null>(null)
function setFlyout(id: string, open: boolean) {
  if (open) activeFlyout.value = id
  else if (activeFlyout.value === id) activeFlyout.value = null
}
const characters = useCharactersStore()
const pending = shallowRef(false)
async function newProject() {
  if (pending.value) return
  pending.value = true
  try {
    const p = await studio.createProjectAsync()
    await navigateTo(`/p/${p.id}`)
  } catch (cause) {
    toast.error(t(cause instanceof Error ? cause.message : 'Could not create the project.'))
  } finally {
    pending.value = false
  }
}
async function newCharacter() {
  if (pending.value) return
  pending.value = true
  try {
    const character = await characters.createAsync()
    await navigateTo(`/characters/${character.id}`)
  } catch (cause) {
    toast.error(t(cause instanceof Error ? cause.message : 'Could not create character.'))
  } finally {
    pending.value = false
  }
}
async function removeProject(id: string) {
  if (pending.value) return
  pending.value = true
  try {
    const active = route.path === `/p/${id}`
    await studio.deleteProjectAsync(id)
    if (active) await navigateTo(studio.projects[0] ? `/p/${studio.projects[0].id}` : '/studio')
  } catch (cause) {
    toast.error(
      t(cause instanceof Error ? cause.message : 'Could not delete the project.'),
      cause instanceof ApiError && cause.status === 410
        ? { duration: Infinity, action: { label: t('Reload workspace'), onClick: () => window.location.reload() } }
        : undefined,
    )
  } finally {
    pending.value = false
  }
}
</script>
<template>
  <div class="studio-shell" :class="{ 'sidebar-collapsed': collapsed }">
    <aside class="studio-sidebar">
      <div class="brand-row">
        <NuxtLink to="/studio" class="brand" :aria-label="t('Vela studio')">
          <VelaBrand />
        </NuxtLink>
        <button
          class="icon-button sidebar-collapse"
          :aria-label="t(collapsed ? 'Expand sidebar' : 'Collapse sidebar')"
          @click="collapsed = !collapsed"
        >
          <ChevronLeft class="size-4" :class="collapsed ? 'rotate-180' : ''" />
        </button>
      </div>
      <div class="workspace-label sidebar-label">
        <span class="workspace-avatar">V</span
        ><span>{{ t('Personal workspace') }}<small>{{ t('Creative studio') }}</small></span>
      </div>
      <nav class="primary-nav" :aria-label="t('Main navigation')">
        <SidebarFlyout :compact="compact" :label="t('Canvas')" to="/studio"
          :open="activeFlyout === 'canvas'" @update:open="setFlyout('canvas', $event)"
          :active="route.path.startsWith('/p/') || route.path === '/studio'">
          <template #icon><LayoutGrid class="size-[17px] shrink-0" /></template>
          <template #default="{ close }">
            <NuxtLink to="/studio" class="flyout-link" @click="close">{{ t('Open canvas') }}</NuxtLink>
            <button type="button" class="flyout-link" :disabled="pending" @click="close(); newProject()"><Plus class="size-4 shrink-0" />{{ t('New project') }}</button>
            <hr v-if="studio.projects.length" class="flyout-separator" />
            <NuxtLink v-for="project in studio.projects.slice(0, 6)" :key="project.id" :to="`/p/${project.id}`" class="flyout-link" @click="close">{{ project.title }}</NuxtLink>
          </template>
        </SidebarFlyout>
        <SidebarFlyout :compact="compact" :label="t('Characters')" to="/characters" :active="route.path.startsWith('/characters')"
          :open="activeFlyout === 'characters'" @update:open="setFlyout('characters', $event)">
          <template #icon><UsersRound class="size-[17px] shrink-0" /></template>
          <template #default="{ close }">
            <NuxtLink to="/characters" class="flyout-link" @click="close">{{ t('All characters') }}</NuxtLink>
            <button type="button" class="flyout-link" :disabled="pending" @click="close(); newCharacter()"><Plus class="size-4 shrink-0" />{{ t('Create character') }}</button>
            <hr v-if="characters.items.length" class="flyout-separator" />
            <NuxtLink v-for="character in characters.items.slice(0, 6)" :key="character.id" :to="`/characters/${character.id}`" class="flyout-link" @click="close">{{ character.name || t('Untitled character') }}</NuxtLink>
          </template>
        </SidebarFlyout>
        <SidebarFlyout :compact="compact" :label="t('Library')" to="/library" :active="route.path === '/library'"
          :open="activeFlyout === 'library'" @update:open="setFlyout('library', $event)">
          <template #icon><Images class="size-[17px] shrink-0" /></template>
          <template #default="{ close }">
            <NuxtLink to="/library" class="flyout-link" @click="close">{{ t('All references') }}</NuxtLink>
            <NuxtLink to="/favorites" class="flyout-link" @click="close">{{ t('Favorites') }}</NuxtLink>
          </template>
        </SidebarFlyout>
        <SidebarFlyout :compact="compact" :label="t('Favorites')" to="/favorites" :active="route.path === '/favorites'"
          :open="activeFlyout === 'favorites'" @update:open="setFlyout('favorites', $event)">
          <template #icon><Heart class="size-[17px] shrink-0" /></template>
          <template #default="{ close }">
            <NuxtLink to="/favorites" class="flyout-link" @click="close">{{ t('Saved media') }}</NuxtLink>
            <NuxtLink to="/library" class="flyout-link" @click="close">{{ t('All references') }}</NuxtLink>
          </template>
        </SidebarFlyout>
      </nav>
      <div class="project-section">
        <div class="section-heading">
          <span class="sidebar-label">{{ t('Projects') }}</span
          ><button
            class="icon-button"
            :title="t('New project')"
            :aria-label="t('New project')"
            :disabled="pending"
            @click="newProject"
          >
            <Plus class="size-4" />
          </button>
        </div>
        <div
          v-for="item in studio.projects"
          :key="item.id"
          class="project-link"
          :class="{ active: route.path === `/p/${item.id}` }"
        >
          <NuxtLink :to="`/p/${item.id}`" :title="item.title"
            ><Folder class="size-4 shrink-0" /><span class="sidebar-label truncate">{{
              item.title
            }}</span></NuxtLink
          >
          <button
            class="project-delete icon-button"
            :disabled="pending"
            :aria-label="t('Delete {name}', { name: item.title })"
            @click="removeProject(item.id)"
          >
            <Trash2 class="size-3.5" />
          </button>
        </div>
      </div>
      <div class="sidebar-bottom">
        <TokenBalance />
        <AccountProfile v-if="studio.live" />
        <div class="sidebar-utilities" role="group" :aria-label="t('Workspace tools')">
          <NuxtLink to="/integrations" class="utility-button" :class="{ active: route.path === '/integrations' }"
            :title="t('Connections · API & MCP')" :aria-label="t('Connections · API & MCP')">
            <Plug :size="18" aria-hidden="true" />
          </NuxtLink>
          <NuxtLink to="/help" class="utility-button" :title="t('Help center')" :aria-label="t('Help center')">
            <GraduationCap :size="19" aria-hidden="true" />
          </NuxtLink>
          <DisplayPreferences />
        </div>
      </div>
    </aside>
    <main class="min-w-0 flex-1"><slot /></main>
  </div>
</template>

<style scoped>
.sidebar-utilities { display: flex; justify-content: space-between; align-items: center; gap: 4px; padding: 10px 2px; border-top: 1px solid var(--line); }
.utility-button { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; flex-shrink: 0; border-radius: 8px; color: var(--ink-2); }
.utility-button:hover, .utility-button.active { color: var(--ink); background: var(--surface-2); }
.utility-button.active { color: var(--accent); }
.sidebar-collapsed .sidebar-utilities { flex-wrap: wrap; justify-content: center; }
.sidebar-collapsed .sidebar-utilities :deep(.display-preferences) { flex-direction: column; }
@media (max-width: 960px) {
  .sidebar-utilities { flex-wrap: wrap; justify-content: center; }
  .sidebar-utilities :deep(.display-preferences) { flex-direction: column; }
}
</style>
