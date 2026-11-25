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
  ShieldCheck,
  GraduationCap,
  Plug,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import DisplayPreferences from '~/shared/preferences/DisplayPreferences.vue'
import { useLocale } from '~/shared/i18n/useLocale'
import VelaBrand from '~/shared/ui/VelaBrand.vue'
import AccountProfile from '~/features/workspace/AccountProfile.vue'
import TokenBalance from '~/features/billing/TokenBalance.vue'
import { useStudioStore } from '~/stores/studio'
import { useBillingStore } from '~/stores/billing'
import { ApiError } from '~/shared/api/workspace'
const { t } = useLocale()
const studio = useStudioStore()
const billing = useBillingStore()
const route = useRoute()
const collapsed = shallowRef(false)
const pending = shallowRef(false)
async function newProject() {
  if (pending.value) return
  pending.value = true
  try {
    const p = await studio.createProjectAsync()
    await navigateTo(`/p/${p.id}`)
  } catch (cause) {
    toast.error(cause instanceof Error ? cause.message : t('Could not create the project.'))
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
      cause instanceof Error ? cause.message : t('Could not delete the project.'),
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
        <NuxtLink
          v-for="item in [
            { to: '/studio', label: 'Canvas', icon: LayoutGrid },
            { to: '/characters', label: 'Characters', icon: UsersRound },
            { to: '/library', label: 'Library', icon: Images },
            { to: '/favorites', label: 'Favorites', icon: Heart },
          ]"
          :key="item.to"
          :to="item.to"
          :title="t(item.label)"
          class="nav-item"
          :class="{
            active:
              item.to === '/studio' ? route.path.startsWith('/p/') || route.path === '/studio' : route.path.startsWith(item.to),
          }"
          ><component :is="item.icon" class="size-[17px] shrink-0" /><span
            class="sidebar-label"
            >{{ t(item.label) }}</span
          ></NuxtLink
        >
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
        <button class="new-project sidebar-label" :disabled="pending" @click="newProject">
          <Plus class="size-4" /> {{ t('New project') }}
        </button>
      </div>
      <div class="sidebar-bottom">
        <NuxtLink v-if="billing.wallet?.isAdmin" to="/vl-admin-panel" class="nav-item" :title="t('Admin panel')">
          <ShieldCheck class="size-[17px] shrink-0" /><span class="sidebar-label">{{ t('Admin panel') }}</span>
        </NuxtLink>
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
