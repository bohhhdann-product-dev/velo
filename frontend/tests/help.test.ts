import assert from 'node:assert/strict'
import test from 'node:test'
import { isPublicHelpRoute } from '../app/entities/help/routes'
import { HELP_ARTICLES } from '../app/entities/help/articles'
import { helpBlockText, searchHelp } from '../app/entities/help/navigation'
import { helpUk } from '../app/shared/i18n/help.uk'

test('public help routing never includes account, workspace or API paths', () => {
  for (const path of ['/help', '/help/', '/help/api', '/help/mcp/', '/help/not-an-article'])
    assert.equal(isPublicHelpRoute(path), true, path)
  for (const path of ['/', '/integrations', '/integrations?tab=mcp', '/studio', '/p/demo', '/vl-admin-panel', '/api/v1/models', '/api/developer/credentials', '/helpdesk', '/help/api/private', '/help/../studio', '//help', '/HELP', '/help/%2e%2e', '/help/api?token=value'])
    assert.equal(isPublicHelpRoute(path), false, path)
})

test('help search handles whitespace, case, error codes and no matches', () => {
  assert.deepEqual(searchHelp('   '), [])
  assert.deepEqual(searchHelp('ZZZ_UNDOCUMENTED_XYZ'), [])
  assert.deepEqual(searchHelp('  MCP  '), searchHelp('mcp'))
  assert.ok(searchHelp('429').some(result => result.href.includes('#')))
  assert.ok(searchHelp('expectedRevision').some(result => result.href.startsWith('/help/api')))
  assert.ok(searchHelp('revoked').length > 0)
})

test('documentation links and search anchors resolve to real articles and sections', () => {
  assert.equal(new Set(HELP_ARTICLES.map(article => article.slug)).size, HELP_ARTICLES.length)
  const resolve = (href: string) => {
    const [path, hash] = href.split('#')
    if (path === '/help') return
    const article = HELP_ARTICLES.find(article => `/help/${article.slug}` === path)
    assert.ok(article, href)
    if (hash) assert.ok(article.sections.some(section => section.id === hash), href)
  }
  for (const article of HELP_ARTICLES) {
    assert.match(article.slug, /^[a-z0-9-]+$/)
    assert.ok(article.sections.length > 0)
    assert.equal(new Set(article.sections.map(section => section.id)).size, article.sections.length)
    for (const section of article.sections) {
      assert.match(section.id, /^[a-z0-9-]+$/)
      for (const block of section.blocks) {
        if (block.type === 'links') for (const link of block.items) {
          assert.ok(link.href.startsWith('/help') || link.href.startsWith('https://') || ['/integrations', '/integrations?tab=mcp'].includes(link.href), link.href)
          if (link.href.startsWith('/help')) resolve(link.href)
        }
        if (block.type === 'table') for (const row of block.rows) assert.equal(row.length, block.columns.length)
        if (block.type === 'code' && block.language === 'json') assert.doesNotThrow(() => JSON.parse(block.value), block.label)
      }
    }
  }
  for (const term of ['MCP', '429', 'revision', 'token', 'Clerk', 'models'])
    for (const result of searchHelp(term)) resolve(result.href)
})

test('every help display string has Ukrainian copy and API identifiers remain intact', () => {
  const strings = new Set<string>()
  const prose = new Set<string>()
  const add = (...values: string[]) => values.forEach(value => { strings.add(value); prose.add(value) })
  for (const article of HELP_ARTICLES) {
    add(article.title, article.summary, article.category)
    for (const section of article.sections) {
      add(section.title)
      for (const block of section.blocks) {
        switch (block.type) {
          case 'paragraph': add(block.text); break
          case 'note': add(block.title, block.text); break
          case 'list': add(...block.items); break
          case 'code': add(block.label); break
          case 'table': add(...block.columns); block.rows.flat().forEach(cell => strings.add(cell)); break
          case 'links': add(...block.items.map(link => link.label)); break
        }
      }
    }
  }
  for (const source of strings) {
    assert.ok(Object.hasOwn(helpUk, source), `Missing help translation: ${source}`)
    const translated = helpUk[source]!
    assert.ok(translated.trim())
    if (prose.has(source) && !['API', 'MCP'].includes(source)) assert.match(translated, /[А-Яа-яІіЇїЄєҐґ]/, `Untranslated prose: ${source}`)
    // Machine-readable identifiers may also appear inside prose and tables.
    const identifiers = source.match(/\b(?:[a-z]+[A-Z][a-zA-Z0-9]*|[A-Z][A-Z0-9]+(?:_[A-Z0-9]+)+|[a-z]+_[a-z0-9_]+|(?:models|balance|projects|assets|generations):[a-z]+)\b/g) ?? []
    for (const identifier of identifiers) assert.ok(translated.includes(identifier), `Changed ${identifier}: ${source}`)
    const paths = source.match(/(?:https?:\/\/|~\/|--env-file=\/|\/(?:api|projects|integrations|studio|absolute)\b)[^\s,;)]*/g) ?? []
    for (const path of paths) assert.ok(translated.includes(path), `Changed path ${path}: ${source}`)
  }
  assert.deepEqual(Object.keys(helpUk).sort(), [...strings].sort(), 'Help dictionary contains only article copy')
})

test('Ukrainian help search finds article bodies and retains code/English searches', () => {
  const translate = (source: string) => helpUk[source] ?? source
  const before = JSON.stringify(HELP_ARTICLES)
  const results = searchHelp('відкликання', translate)
  assert.ok(results.some(result => result.href === '/help/api#authentication'))
  assert.ok(results.every(result => /[А-Яа-яІіЇїЄєҐґ]/.test(result.excerpt)))
  assert.ok(searchHelp('зарезервовану', translate).some(result => result.href === '/help/getting-started#available-today'))
  assert.ok(searchHelp('scope', translate).some(result => result.href.startsWith('/help/api')))
  assert.ok(searchHelp('expectedRevision', translate).some(result => result.href.startsWith('/help/api-reference#')))
  assert.ok(searchHelp('  429  ', translate).some(result => result.href.startsWith('/help/')))
  assert.deepEqual(searchHelp('немаєтакоїфрази', translate), [])
  for (const article of HELP_ARTICLES) for (const section of article.sections) for (const block of section.blocks) {
    if (block.type === 'code') assert.ok(helpBlockText(block, translate).endsWith(block.value), block.label)
  }
  assert.equal(JSON.stringify(HELP_ARTICLES), before, 'Localization never mutates canonical article data')
})

test('actual article renders Ukrainian prose and captions with unchanged commands and links', async () => {
  const { registerHooks } = await import('node:module')
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const { parse, compileScript } = await import('vue/compiler-sfc')
  const ts = await import('typescript')
  const { createSSRApp, h, shallowRef } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const { providePreferences } = await import('../app/shared/i18n/useLocale')
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith('~/')) return { url: new URL(`../app/${specifier.slice(2)}${specifier.endsWith('.vue') ? '' : '.ts'}`, import.meta.url).href, shortCircuit: true }
      return next(specifier, context)
    },
    load(url, context, next) {
      if (!url.endsWith('.vue')) return next(url, context)
      const filename = fileURLToPath(url)
      const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
      const source = `import { computed, shallowRef, watch, onBeforeUnmount } from 'vue';\n` + compileScript(descriptor, { id: url, inlineTemplate: true }).content
      return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
    },
  })
  try {
    // Loaded through the same SFC compiler as the app, with the real HelpCode child.
    const { default: HelpArticle } = await import('../app/features/help/HelpArticle.vue')
    const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
    for (const locale of ['en', 'uk'] as const) for (const article of HELP_ARTICLES) {
      const app = createSSRApp({ setup() {
        providePreferences(shallowRef(locale), shallowRef('dark'))
        return () => h(HelpArticle, { article })
      } })
      app.component('NuxtLink', { props: ['to'], setup(props, { slots }) { return () => h('a', { href: props.to }, slots.default?.()) } })
      const html = await renderToString(app)
      const copy = (source: string) => escape(locale === 'uk' ? helpUk[source]! : source)
      assert.ok(html.includes(`lang="${locale}"`))
      assert.ok(html.includes(copy(article.title)))
      for (const section of article.sections) {
        assert.ok(html.includes(`id="${section.id}"`))
        assert.ok(html.includes(copy(section.title)))
        for (const block of section.blocks) {
          if (block.type === 'paragraph') assert.ok(html.includes(copy(block.text)), block.text)
          if (block.type === 'list') for (const item of block.items) assert.ok(html.includes(copy(item)), item)
          if (block.type === 'note') { assert.ok(html.includes(copy(block.title))); assert.ok(html.includes(copy(block.text))) }
          if (block.type === 'table') for (const cell of [...block.columns, ...block.rows.flat()]) assert.ok(html.includes(copy(cell)), cell)
          if (block.type === 'links') for (const link of block.items) { assert.ok(html.includes(`href="${escape(link.href)}"`)); assert.ok(html.includes(copy(link.label))) }
          if (block.type === 'code') {
            assert.ok(html.includes(`<code>${escape(block.value)}</code>`), `Changed command block: ${block.label}`)
            assert.ok(html.includes(copy(block.label)), block.label)
          }
        }
      }
    }
  } finally { hooks.deregister() }
})
