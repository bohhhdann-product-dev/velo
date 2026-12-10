// Mount the real locale composable with Vue's in-memory renderer. Only Clerk's
// injected readiness context and browser instance are synthetic. The public
// updateClerkOptions implementation and both locale resources are real SDK code.
// No browser, credentials, accounts, consent action or network request is used.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { createRenderer, h, shallowRef } from 'vue'
import { enUS } from '@clerk/localizations/en-US'
import { ukUA } from '@clerk/localizations/uk-UA'

const officialBefore = JSON.stringify(ukUA)
const instance = shallowRef(undefined)
const locale = shallowRef('uk')
const calls = []
const previousWindow = globalThis.window
const previousFetch = globalThis.fetch
let networkAttempts = 0
let app

globalThis.__velaClerkLocaleInstance = instance
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@clerk/nuxt/composables') {
      return { shortCircuit: true, url: 'vela-clerk-test:context' }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'vela-clerk-test:context') {
      return {
        shortCircuit: true,
        format: 'module',
        source: 'export const useClerk = () => globalThis.__velaClerkLocaleInstance',
      }
    }
    return next(url, context)
  },
})

function leaves(object, path = '', result = {}) {
  for (const [key, value] of Object.entries(object ?? {})) {
    const name = path ? `${path}.${key}` : key
    if (value && typeof value === 'object') leaves(value, name, result)
    else if (typeof value === 'string' && value) result[name] = value
  }
  return result
}

try {
  globalThis.fetch = () => {
    networkAttempts++
    throw new Error('The auth locale test must not make network requests')
  }
  delete globalThis.window
  const { useClerkLocale } = await import('../app/shared/auth/useClerkLocale.ts')
  const fakeClerk = {
    loaded: true,
    __internal_updateProps(update) { calls.push(update) },
  }
  const renderer = createRenderer({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    setText() {}, setElementText() {}, patchProp() {}, insert() {}, remove() {},
    parentNode() { return null }, nextSibling() { return null },
  })
  function mount() {
    app = renderer.createApp({
      setup() {
        useClerkLocale(locale)
        return () => h('div')
      },
    })
    app.mount({})
  }

  mount()
  assert.equal(calls.length, 0, 'SSR/startup without window does not update Clerk')
  locale.value = 'en'
  locale.value = 'uk'
  assert.equal(calls.length, 0, 'changes before SDK readiness are safe')
  instance.value = { loaded: false }
  assert.equal(calls.length, 0, 'an unloaded SDK instance is ignored')

  globalThis.window = { Clerk: fakeClerk }
  instance.value = fakeClerk
  assert.equal(calls.length, 1, 'latest saved locale applies synchronously after SDK load')
  const ukrainian = calls[0].options.localization
  const entryCopy = [
    ukrainian.signIn.start.title, ukrainian.signIn.start.titleCombined,
    ukrainian.signUp.start.title, ukrainian.formFieldInputPlaceholder__emailAddress,
    ukrainian.formFieldInputPlaceholder__password, ukrainian.formButtonPrimary,
    ukrainian.signIn.forgotPassword.title, ukrainian.userButton.action__manageAccount,
    ukrainian.userButton.action__openUserMenu, ukrainian.userProfile.navbar.account,
    ukrainian.userProfile.navbar.security, ukrainian.unstable__errors.something_went_wrong,
  ]
  for (const text of entryCopy) assert.match(text, /[А-Яа-яІіЇїЄєҐґ]/, 'entry copy is Ukrainian')

  // The official Ukrainian dictionary is incomplete. Guard the auth flows and
  // account menu against silently reintroducing English fallback strings.
  const canonical = leaves(enUS)
  const translated = leaves(ukrainian)
  const authKeys = Object.keys(canonical).filter(key => /^(signIn|signUp|userButton)\./.test(key))
  for (const key of authKeys) {
    assert(translated[key], `Missing auth localization key: ${key}`)
    assert.match(translated[key], /[А-Яа-яІіЇїЄєҐґ]/, `English auth fallback: ${key}`)
  }

  locale.value = 'en'
  assert.equal(calls.length, 2, 'English selection updates immediately')
  assert.equal(calls.at(-1).options.localization, enUS, 'English selection restores the complete resource')
  locale.value = 'uk'
  assert.equal(calls.length, 3, 'Ukrainian selection updates immediately')
  assert.equal(calls.at(-1).options.localization, ukrainian)
  locale.value = 'uk'
  assert.equal(calls.length, 3, 'unchanged locale does not repeat the update')
  assert.equal(JSON.stringify(ukUA), officialBefore, 'official dictionary is not mutated')

  for (const call of calls) {
    assert.deepEqual(Object.keys(call.options), ['localization'], 'auth/redirect options are not overwritten')
    assert.equal(call.appearance, undefined, 'existing appearance is not replaced')
  }

  app.unmount()
  app = undefined
  locale.value = 'en'
  instance.value = { ...fakeClerk }
  assert.equal(calls.length, 3, 'unmount disposes the watcher')

  mount()
  assert.equal(calls.length, 4, 'already-loaded SDK initializes on a fresh mount')
  assert.equal(calls.at(-1).options.localization, enUS)
  app.unmount()
  app = undefined
  locale.value = 'uk'
  assert.equal(calls.length, 4, 'remounted watcher is also disposed')
  assert.equal(networkAttempts, 0)
  console.log(`Auth locale passed: ${authKeys.length} Ukrainian auth/menu keys, delayed load, both switch directions, partial updates and mount/unmount lifecycle.`)
} finally {
  app?.unmount()
  hooks.deregister()
  delete globalThis.__velaClerkLocaleInstance
  if (previousWindow === undefined) delete globalThis.window
  else globalThis.window = previousWindow
  globalThis.fetch = previousFetch
}
