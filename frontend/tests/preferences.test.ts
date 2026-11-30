import assert from 'node:assert/strict'
import test from 'node:test'
import { computed, createSSRApp, h, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPreferences, normalizeLocale, normalizeTheme, providePreferences, translate, useLocale, type Locale, type Theme } from '../app/shared/i18n/useLocale'

test('a preference change updates existing labels without editing user content', () => {
  const preferences = createPreferences(shallowRef<Locale>('en'), shallowRef<Theme>('dark'))
  const label = computed(() => preferences.t('Projects'))
  assert.equal(label.value, 'Projects')
  preferences.setLocale('uk')
  assert.equal(label.value, 'Проєкти')
  const userPrompt = 'A quiet Ukrainian forest, @olena'
  assert.equal(preferences.t(userPrompt), userPrompt)
  preferences.toggleTheme()
  assert.equal(preferences.theme.value, 'light')
  preferences.setLocale('en')
  assert.equal(label.value, 'Projects')
  assert.equal(preferences.theme.value, 'light', 'language and appearance are independent')
})

test('concurrent server renders use separate preferences and escape interpolated user text', async () => {
  function render(locale: Locale, theme: Theme) {
    const Child = { setup() { const p = useLocale(); return () => h('button', { lang: p.locale.value, 'data-theme': p.theme.value }, p.t('Delete {name}', { name: '<script>hello</script>' })) } }
    return renderToString(createSSRApp({ setup() {
      providePreferences(shallowRef(locale), shallowRef(theme))
      return () => h(Child)
    } }))
  }
  const [uk, en] = await Promise.all([render('uk', 'light'), render('en', 'dark')])
  assert.match(uk, /lang="uk" data-theme="light"/)
  assert.match(uk, /Видалити/)
  assert.match(en, /lang="en" data-theme="dark"/)
  assert.match(en, /Delete/)
  assert.ok(!uk.includes('<script>'))
  assert.ok(!en.includes('Видалити'))
})

test('invalid saved preferences fall back and unknown technical messages remain readable', () => {
  for (const value of [undefined, null, 'system', 'UK', '<script>', {}, 1]) {
    assert.equal(normalizeLocale(value), 'en')
    assert.equal(normalizeTheme(value), 'dark')
  }
  assert.equal(normalizeLocale('uk'), 'uk')
  assert.equal(normalizeTheme('light'), 'light')
  assert.equal(translate('uk', 'Request returned 429'), 'Request returned 429')
  assert.equal(translate('uk', 'Missing {value}'), 'Missing {value}')
})

test('standalone previews default to English without changing other requests', async () => {
  // Store/composable regression harnesses may run without a component instance.
  assert.equal(useLocale().t('Projects'), 'Projects')
  const markup = await renderToString(createSSRApp({ setup() {
    const p = useLocale()
    p.setLocale('uk')
    p.toggleTheme()
    return () => h('span', { lang: p.locale.value, 'data-theme': p.theme.value }, p.t('Projects'))
  } }))
  assert.equal(markup, '<span lang="en" data-theme="dark">Projects</span>')
})


test('catalog readiness messages translate without rewriting arbitrary model-like user text', () => {
  assert.equal(translate('uk', 'MiniMax H3 generation is paused.'), 'Генерацію MiniMax H3 призупинено.')
  assert.equal(translate('uk', 'Nano Banana Pro is not connected yet.'), 'Nano Banana Pro ще не підключено.')
  assert.equal(translate('en', 'MiniMax H3 generation is paused.'), 'MiniMax H3 generation is paused.')
  assert.equal(translate('uk', 'My character generation is paused.'), 'My character generation is paused.')
})
