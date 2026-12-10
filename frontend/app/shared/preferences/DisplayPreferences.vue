<script setup lang="ts">
import { Check, Moon, Sun } from 'lucide-vue-next'
import { DropdownMenuContent, DropdownMenuItemIndicator, DropdownMenuLabel, DropdownMenuPortal, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import { useLocale, type Locale } from '~/shared/i18n/useLocale'
const { locale, theme, t, setLocale, toggleTheme } = useLocale()
function changeLanguage(value: unknown) { if (value === 'en' || value === 'uk') setLocale(value as Locale) }
</script>

<template>
  <div class="display-preferences">
    <button type="button" class="preference-button" :aria-label="t(theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme')"
      :title="t(theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme')" @click="toggleTheme">
      <Sun v-if="theme === 'dark'" :size="18" aria-hidden="true" />
      <Moon v-else :size="18" aria-hidden="true" />
    </button>
    <DropdownMenuRoot>
      <DropdownMenuTrigger class="preference-button language-trigger" :aria-label="t('Change language')" :title="t('Change language')">
        <span aria-hidden="true">{{ locale === 'uk' ? 'УК' : 'EN' }}</span>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="vela-language-menu" side="top" align="end" :side-offset="8" :collision-padding="12">
          <DropdownMenuLabel class="language-label">{{ t('Language') }}</DropdownMenuLabel>
          <DropdownMenuRadioGroup :model-value="locale" @update:model-value="changeLanguage">
            <DropdownMenuRadioItem class="language-option" value="en"><span lang="en">English</span><DropdownMenuItemIndicator><Check :size="15" /></DropdownMenuItemIndicator></DropdownMenuRadioItem>
            <DropdownMenuRadioItem class="language-option" value="uk"><span lang="uk">Українська</span><DropdownMenuItemIndicator><Check :size="15" /></DropdownMenuItemIndicator></DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
  </div>
</template>

<style scoped>
.display-preferences { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; }
.preference-button { width: 34px; height: 34px; display: inline-flex; align-items: center; justify-content: center; color: var(--ink-2); border: 1px solid transparent; border-radius: 8px; }
.preference-button:hover, .preference-button[data-state='open'] { background: var(--surface-2); color: var(--ink); }
.language-trigger { font-size: 11px; font-weight: 600; letter-spacing: .02em; }
:global(.vela-language-menu) { z-index: 120; width: 192px; padding: 6px; border: 1px solid var(--line-strong); border-radius: 12px; background: var(--surface); box-shadow: var(--shadow-float); color: var(--ink); }
.language-label { padding: 8px 10px 6px; color: var(--ink-3); font-size: 11px; }
.language-option { display: flex; align-items: center; justify-content: space-between; gap: 20px; min-height: 38px; padding: 8px 10px; border-radius: 7px; font-size: 13px; cursor: pointer; outline: none; }
.language-option[data-highlighted] { background: var(--surface-2); }
.language-option[data-state='checked'] { color: var(--accent); }
</style>
