import test from 'node:test'
import assert from 'node:assert/strict'
import { createLegalAcceptanceClient } from '../app/features/legal/legalAcceptanceClient'
import type { LegalAcceptanceStatus } from '../app/entities/legal/acceptance'
import type { WorkspaceApi } from '../app/shared/api/workspace'

const status = (hash = 'a'.repeat(64)): LegalAcceptanceStatus => ({
  required: true,
  mode: 'draft_acknowledgement',
  release: {
    version: 'test-draft-1', contentHash: hash, status: 'draft', effectiveAt: null,
    locale: 'en', statement: 'I acknowledge this test draft.',
    documents: [{ id: 'terms', title: 'Terms', path: '/terms' }],
  },
  acceptedAt: null,
})
const accepted = (input = status()): LegalAcceptanceStatus => ({
  ...input, required: false, acceptedAt: '2026-11-24T12:00:00.000Z',
})
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
function request(handler: (path: string, options?: Parameters<WorkspaceApi['request']>[1]) => Promise<unknown>): WorkspaceApi['request'] {
  return <T>(path: string, options?: Parameters<WorkspaceApi['request']>[1]) => handler(path, options) as Promise<T>
}

test('unchecked confirmation never sends a request', async () => {
  let requests = 0
  const client = createLegalAcceptanceClient(request(async () => { requests++; return accepted() }), () => 1)
  assert.equal(await client.submit(status(), false), 'failed')
  assert.equal(requests, 0)
  assert.equal(client.pending.value, false)
  assert.match(client.error.value, /checkbox/)
})

test('confirmation freezes only the version, hash and explicit accepted value; repeated clicks do not write twice', async () => {
  const response = deferred<LegalAcceptanceStatus>()
  const calls: Array<{ path: string; options: Parameters<WorkspaceApi['request']>[1] }> = []
  const client = createLegalAcceptanceClient(request((path, options) => { calls.push({ path, options }); return response.promise }), () => 1)
  const release = status()
  const pending = client.submit(release, true)
  assert.equal(client.pending.value, true)
  assert.equal(await client.submit(release, true), 'ignored')
  release.release.version = 'changed-after-click'
  release.release.contentHash = 'b'.repeat(64)
  assert.deepEqual(calls, [{ path: '/api/legal/acceptance', options: { method: 'POST', body: {
    version: 'test-draft-1', contentHash: 'a'.repeat(64), accepted: true,
  } } }])
  response.resolve(accepted())
  assert.equal(await pending, 'accepted')
  assert.equal(client.pending.value, false)
  assert.equal(await client.submit(status(), true), 'ignored')
  assert.equal(calls.length, 1)
})

test('409 returns a stale result for the gate to refresh; it does not mark the release accepted', async () => {
  const client = createLegalAcceptanceClient(request(async () => { throw Object.assign(new Error('Release changed'), { status: 409 }) }), () => 1)
  assert.equal(await client.submit(status(), true), 'stale')
  assert.equal(client.pending.value, false)
  client.clear()
  assert.equal(await client.submit(status('b'.repeat(64)), false), 'failed')
})

test('a release that changes in the response also requires a fresh review', async () => {
  const client = createLegalAcceptanceClient(request(async () => accepted(status('b'.repeat(64)))), () => 1)
  assert.equal(await client.submit(status(), true), 'stale')
  assert.equal(client.pending.value, false)
})

test('network failure is visible and explicit retry sends the same confirmation', async () => {
  const bodies: unknown[] = []
  const client = createLegalAcceptanceClient(request(async (_path, options) => {
    bodies.push(options?.body)
    if (bodies.length === 1) throw new Error('Connection lost')
    return accepted()
  }), () => 1)
  assert.equal(await client.submit(status(), true), 'failed')
  assert.equal(client.error.value, 'Connection lost')
  assert.equal(client.pending.value, false)
  assert.equal(await client.submit(status(), true), 'accepted')
  assert.equal(client.error.value, '')
  assert.deepEqual(bodies[0], bodies[1])
})

test('an earlier account response cannot complete or unlock the current account request', async () => {
  let session = 1
  const oldResponse = deferred<LegalAcceptanceStatus>()
  const newResponse = deferred<LegalAcceptanceStatus>()
  let requests = 0
  const client = createLegalAcceptanceClient(request(() => ++requests === 1 ? oldResponse.promise : newResponse.promise), () => session)
  const old = client.submit(status(), true)
  session++
  client.clear()
  const next = client.submit(status('b'.repeat(64)), true)
  oldResponse.resolve(accepted())
  assert.equal(await old, 'ignored')
  assert.equal(client.pending.value, true)
  assert.equal(client.error.value, '')
  newResponse.resolve(accepted(status('b'.repeat(64))))
  assert.equal(await next, 'accepted')
  assert.equal(client.pending.value, false)
})

test('unmount or release replacement discards a late error', async () => {
  const response = deferred<LegalAcceptanceStatus>()
  const client = createLegalAcceptanceClient(request(() => response.promise), () => 1)
  const pending = client.submit(status(), true)
  client.clear()
  response.reject(new Error('Old failure'))
  assert.equal(await pending, 'ignored')
  assert.equal(client.error.value, '')
  assert.equal(client.pending.value, false)
})
