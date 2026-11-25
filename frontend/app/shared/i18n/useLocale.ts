import { hasInjectionContext, inject, provide, readonly, shallowRef, type InjectionKey, type Ref } from 'vue'
import { uk } from './uk'

export type Locale = 'en' | 'uk'
export type Theme = 'dark' | 'light'
export type CopyValues = Record<string, string | number>
export type Translator = (source: string, values?: CopyValues) => string

export function translate(locale: Locale, source: string, values: CopyValues = {}): string {
  const copy = locale === 'uk' && Object.hasOwn(uk, source) ? uk[source]! : source
  return copy.replace(/\{(\w+)\}/g, (match, name: string) => Object.hasOwn(values, name) ? String(values[name]) : match)
}
export function normalizeLocale(value: unknown): Locale { return value === 'uk' ? 'uk' : 'en' }
export function normalizeTheme(value: unknown): Theme { return value === 'light' ? 'light' : 'dark' }

export function createPreferences(locale: Ref<Locale>, theme: Ref<Theme>) {
  return {
    locale: readonly(locale),
    theme: readonly(theme),
    t: ((source, values) => translate(locale.value, source, values)) as Translator,
    setLocale(value: Locale) { locale.value = normalizeLocale(value) },
    setTheme(value: Theme) { theme.value = normalizeTheme(value) },
    toggleTheme() { theme.value = theme.value === 'dark' ? 'light' : 'dark' },
  }
}
type Preferences = ReturnType<typeof createPreferences>
const preferencesKey: InjectionKey<Preferences> = Symbol('vela.preferences')
export function providePreferences(locale: Ref<Locale>, theme: Ref<Theme>): Preferences {
  const preferences = createPreferences(locale, theme)
  provide(preferencesKey, preferences)
  return preferences
}
// Components can also be rendered independently (previews, isolated tests). The
// optional default is immutable; it never shares mutable state across requests.
const defaultPreferences: Preferences = {
  locale: readonly(shallowRef<Locale>('en')),
  theme: readonly(shallowRef<Theme>('dark')),
  t: (source, values) => translate('en', source, values),
  setLocale() {}, setTheme() {}, toggleTheme() {},
}
export function useLocale(): Preferences {
  return hasInjectionContext() ? inject(preferencesKey, defaultPreferences) : defaultPreferences
}
