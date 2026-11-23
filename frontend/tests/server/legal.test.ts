import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import type { H3Event } from 'h3'
import { LEGAL_RELEASE } from '../../app/entities/legal/release'
import { describeLegalUserAgent, legalRequestContext, MAX_LEGAL_USER_AGENT_LENGTH } from '../../server/utils/legal-context'
import { legalAcceptanceMode, legalReleaseDescriptor } from '../../server/services/legal'

test('legal request evidence is coarse, bounded reported data and ignores all forwarded IP headers', () => {
  const event = { node: { req: { socket: { remoteAddress: '127.0.0.1' }, headers: {
    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15 Safari/604.1',
    'x-forwarded-for': '203.0.113.66', 'x-real-ip': '203.0.113.67', forwarded: 'for=203.0.113.68',
  } } } } as unknown as H3Event
  assert.deepEqual(legalRequestContext(event), { ipAddress: '127.0.0.1', ipSource: 'socket',
    ...describeLegalUserAgent(event.node.req.headers['user-agent']) })
  assert.deepEqual(legalRequestContext(event).device, { type: 'mobile', browser: 'Safari', os: 'iOS' })
  const withoutPeer = { node: { req: { socket: {}, headers: event.node.req.headers } } } as unknown as H3Event
  assert.equal(legalRequestContext(withoutPeer).ipAddress, null, 'No fallback to forwarded headers')
  const unknown = describeLegalUserAgent(undefined)
  assert.deepEqual(unknown, { userAgent: '', device: { type: 'unknown', browser: 'Unknown', os: 'Unknown' } })
  const bounded = describeLegalUserAgent(`a\0\r\nb${'x'.repeat(2000)}`)
  assert.equal(bounded.userAgent.length, MAX_LEGAL_USER_AGENT_LENGTH)
  assert.doesNotMatch(bounded.userAgent, /[\u0000-\u001f\u007f]/)
  assert.deepEqual(describeLegalUserAgent('Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36 Edg/140.0').device,
    { type: 'desktop', browser: 'Edge', os: 'Windows' })
  assert.equal(describeLegalUserAgent('Mozilla/5.0 (Linux; Android 14) Chrome/140.0').device.type, 'tablet')
  assert.equal(describeLegalUserAgent('Mozilla/5.0 Googlebot/2.1').device.type, 'bot')
})

test('release hashing covers exact documents, statement and version; invalid future activation fails closed', () => {
  const descriptor = legalReleaseDescriptor()
  assert.equal(descriptor.contentHash, createHash('sha256').update(JSON.stringify(LEGAL_RELEASE)).digest('hex'))
  assert.equal(descriptor.dto.documents.length, 5)
  assert.notEqual(legalReleaseDescriptor({ ...LEGAL_RELEASE, statement: `${LEGAL_RELEASE.statement} Changed.` }).contentHash, descriptor.contentHash)
  assert.notEqual(legalReleaseDescriptor({ ...LEGAL_RELEASE, version: `${LEGAL_RELEASE.version}-next` }).contentHash, descriptor.contentHash)
  assert.throws(() => legalReleaseDescriptor({ ...LEGAL_RELEASE, status: 'published', effectiveAt: '2999-01-01T00:00:00.000Z' }), { statusCode: 503 })
  assert.throws(() => legalReleaseDescriptor({ ...LEGAL_RELEASE, status: 'published', effectiveAt: null }), { statusCode: 503 })
  assert.throws(() => legalReleaseDescriptor({ ...LEGAL_RELEASE, effectiveAt: 'not-a-date' }), { statusCode: 503 })
  assert.throws(() => legalReleaseDescriptor({ ...LEGAL_RELEASE, documents: {} as typeof LEGAL_RELEASE.documents }), { statusCode: 503 })
})

test('draft acknowledgement is an explicit development opt-in, never binding in production', () => {
  const original = { node: process.env.NODE_ENV, preview: process.env.VELA_LEGAL_PREVIEW_ENABLED }
  try {
    delete process.env.VELA_LEGAL_PREVIEW_ENABLED
    process.env.NODE_ENV = 'test'
    assert.equal(legalAcceptanceMode(), null)
    process.env.VELA_LEGAL_PREVIEW_ENABLED = 'true'
    assert.equal(legalAcceptanceMode(), 'draft_acknowledgement')
    process.env.NODE_ENV = 'production'
    assert.equal(legalAcceptanceMode(), null)
    assert.equal(legalAcceptanceMode({ ...LEGAL_RELEASE, status: 'published', effectiveAt: '2020-01-01T00:00:00.000Z' }), 'terms_acceptance')
  } finally {
    if (original.node === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = original.node
    if (original.preview === undefined) delete process.env.VELA_LEGAL_PREVIEW_ENABLED
    else process.env.VELA_LEGAL_PREVIEW_ENABLED = original.preview
  }
})
