import assert from 'node:assert/strict'
import test from 'node:test'
import { isPublicLegalRoute, isLegalReleaseHash, legalArchiveDocument } from '../app/entities/legal/routes'

test('only the legal document routes bypass the workspace sign-in gate', () => {
  for (const path of ['/legal', '/terms', '/privacy', '/acceptable-use', '/refunds', '/cookies']) {
    assert.equal(isPublicLegalRoute(path), true, path)
    assert.equal(isPublicLegalRoute(`${path}/`), true, `${path}/`)
  }
  for (const path of ['', '/', '/studio', '/p/abc', '/characters', '/library', '/favorites', '/billing', '/billing/checkout', '/vl-admin-panel', '/api/admin/users', '/api/billing', '/legal/private', '/privacy/export', '/terms-and-conditions', '/legal/../studio', '//terms', '/%74erms', '/TERMS']) {
    assert.equal(isPublicLegalRoute(path), false, path)
  }
})

test('only exact lowercase SHA-256 release paths bypass sign-in', () => {
  const hash = '0123456789abcdef'.repeat(4)
  assert.equal(isPublicLegalRoute(`/legal/releases/${hash}`), true)
  assert.equal(isPublicLegalRoute(`/legal/releases/${hash}/`), true)
  assert.equal(isLegalReleaseHash(hash), true)
  for (const path of [
    '/legal/releases', '/legal/releases/', '/legal/releases/private',
    `/legal/releases/${hash.slice(1)}`, `/legal/releases/${hash}a`,
    `/legal/releases/${hash.toUpperCase()}`, `/legal/releases/${'g'.repeat(64)}`,
    `/legal/releases/${hash}/private`, `/legal/releases/${hash}/../../studio`,
    `/legal/releases/${hash}?document=terms`, `/legal/releases/%61${hash.slice(1)}`,
    `/api/legal/releases/${hash}`, `//legal/releases/${hash}`,
  ]) assert.equal(isPublicLegalRoute(path), false, path)
  for (const value of [undefined, null, [hash], hash.toUpperCase(), '../studio'])
    assert.equal(isLegalReleaseHash(value), false)
})

test('archive document selection allows only the five known document IDs', () => {
  assert.equal(legalArchiveDocument(undefined), 'terms')
  for (const value of ['terms', 'privacy', 'acceptable-use', 'refunds', 'cookies'])
    assert.equal(legalArchiveDocument(value), value)
  for (const value of ['', null, ['terms'], ['terms', 'privacy'], '__proto__', 'constructor', 'toString', '../studio', '<script>', 'TERMS'])
    assert.equal(legalArchiveDocument(value), null)
})
