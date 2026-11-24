import assert from 'node:assert/strict'
import test from 'node:test'
import { isPublicHelpRoute } from '../app/entities/help/routes'
import { HELP_ARTICLES } from '../app/entities/help/articles'
import { searchHelp } from '../app/entities/help/navigation'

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
