import assert from 'node:assert/strict'
import test from 'node:test'
import { isPublicLegalRoute } from '../app/entities/legal/routes'

test('only the legal document routes bypass the workspace sign-in gate', () => {
  for (const path of ['/legal', '/terms', '/privacy', '/acceptable-use', '/refunds', '/cookies']) {
    assert.equal(isPublicLegalRoute(path), true, path)
    assert.equal(isPublicLegalRoute(`${path}/`), true, `${path}/`)
  }
  for (const path of ['', '/', '/studio', '/p/abc', '/characters', '/library', '/favorites', '/billing', '/billing/checkout', '/vl-admin-panel', '/api/admin/users', '/api/billing', '/legal/private', '/privacy/export', '/terms-and-conditions', '/legal/../studio', '//terms', '/%74erms', '/TERMS']) {
    assert.equal(isPublicLegalRoute(path), false, path)
  }
})
