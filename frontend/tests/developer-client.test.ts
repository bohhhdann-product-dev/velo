import assert from 'node:assert/strict'
import test from 'node:test'
import { shallowRef } from 'vue'
import { createCredentialClient } from '../app/features/developer/credentialClient'
import type { CreateCredentialInput, CreatedCredential, DeveloperCredential, DeveloperSetup } from '../app/entities/developer/types'

type Request = Parameters<typeof createCredentialClient>[0]
type Options = Parameters<Request>[1]
const setup: DeveloperSetup = {
  apiBaseUrl: 'http://127.0.0.1:3457/api/v1', apiOrigin: 'http://127.0.0.1:3457',
  mcp: { command: '/synthetic/node', args: ['/synthetic/vela-mcp/index.mjs'], transport: 'stdio' },
}
const input = (): CreateCredentialInput => ({ name: 'Local assistant', scopes: ['models:read'], expiresInDays: 7 })
const key = (id = 'synthetic-key'): DeveloperCredential => ({
  id, name: 'Local assistant', scopes: ['models:read'], createdAt: '2026-11-24T12:00:00Z',
  expiresAt: '2099-01-01T00:00:00Z', revokedAt: null, lastUsedAt: null,
})
const created = (id = 'synthetic-key'): CreatedCredential => ({ credential: key(id), token: 'synthetic-only-secret' })
function request(handler: (path: string, options?: Options) => Promise<unknown>): Request {
  return <T>(path: string, options?: Options) => handler(path, options) as Promise<T>
}
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (cause: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const read = (path: string, keys: DeveloperCredential[] = []) => path.endsWith('/setup') ? setup : { credentials: keys }
const failure = (status: number, code?: string) => Object.assign(new Error('Do not display raw server data or secrets'), { status, code })

test('load reads setup and metadata without creating credentials', async () => {
  const calls: Array<[string, Options]> = []
  const client = createCredentialClient(request(async (path, options) => {
    calls.push([path, options]); return read(path, [key()])
  }), () => 1)
  assert.equal(await client.load(), true)
  assert.deepEqual(calls, [['/api/developer/setup', undefined], ['/api/developer/credentials', undefined]])
  assert.deepEqual(client.setup.value, setup)
  assert.equal(client.setupError.value, '')
  assert.equal(client.metadataLoaded.value, true)
  assert.equal(client.credentials.value.length, 1)
  assert.equal(client.revealed.value, null)
  client.dispose()
})

test('creation freezes the payload, blocks duplicate mutations and protects the one-time reveal', async () => {
  const response = deferred<CreatedCredential>()
  const writes: Options[] = []
  let reads = 0
  const client = createCredentialClient(request(async (path, options) => {
    if (options?.method === 'POST') { writes.push(options); return response.promise }
    reads++; return read(path)
  }), () => 1)
  await client.load()
  const draft = input()
  draft.scopes.push('models:read')
  const pending = client.create(draft)
  draft.name = 'changed'; draft.scopes.push('projects:read'); draft.expiresInDays = 90
  assert.equal(await client.create(input()), false)
  assert.equal(await client.load(), false)
  assert.equal(reads, 2)
  assert.equal(writes.length, 1)
  assert.deepEqual(writes[0]?.body, input())
  response.resolve(created())
  assert.equal(await pending, true)
  assert.equal(client.busy.value, false)
  assert.equal(client.revealed.value?.token, 'synthetic-only-secret')
  assert.equal(client.credentials.value[0]?.id, 'synthetic-key')
  assert.equal(await client.create(input()), false)
  assert.equal(writes.length, 1)
  client.dismissSecret()
  assert.equal(client.revealed.value, null)
  client.dispose()
})

test('creation waits for metadata and a pending list cannot overwrite a new key', async () => {
  const response = deferred<{ credentials: DeveloperCredential[] }>()
  let writes = 0
  const client = createCredentialClient(request(async (path, options) => {
    if (options) { writes++; return created() }
    return path.endsWith('/setup') ? setup : response.promise
  }), () => 1)
  assert.equal(await client.create(input()), false)
  const loading = client.load()
  assert.equal(await client.create(input()), false)
  assert.equal(await client.load(), false)
  assert.equal(writes, 0)
  response.resolve({ credentials: [] })
  assert.equal(await loading, true)
  assert.equal(await client.create(input()), true)
  assert.equal(client.credentials.value.length, 1)
  client.dispose()
})

test('missing MCP setup does not block API key listing, creation or revocation', async () => {
  let setupFails = true
  const writes: string[] = []
  const client = createCredentialClient(request(async (path, options) => {
    if (options?.method === 'POST') { writes.push('POST'); return created('new-key') }
    if (options?.method === 'DELETE') { writes.push('DELETE'); return { revoked: true, id: 'existing-key' } }
    if (path.endsWith('/setup') && setupFails) throw failure(503)
    return read(path, [key('existing-key')])
  }), () => 1)
  assert.equal(await client.load(), true)
  assert.equal(client.metadataLoaded.value, true)
  assert.equal(client.setup.value, null)
  assert.match(client.setupError.value, /Local MCP configuration is unavailable/)
  assert.equal(client.error.value, '')
  assert.equal(client.unavailable.value, false)
  assert.equal(client.credentials.value[0]?.id, 'existing-key')
  assert.equal(await client.create(input()), true)
  assert.equal(client.revealed.value?.credential.id, 'new-key')
  assert.equal(await client.revoke('existing-key'), true)
  assert.ok(client.credentials.value.find(item => item.id === 'existing-key')?.revokedAt)
  assert.deepEqual(writes, ['POST', 'DELETE'])
  setupFails = false
  assert.equal(await client.load(), true)
  assert.deepEqual(client.setup.value, setup)
  assert.equal(client.setupError.value, '')
  client.dispose()
})

test('successful metadata refresh reconciles an unknown POST while MCP setup remains unavailable', async () => {
  let writes = 0
  const client = createCredentialClient(request(async (path, options) => {
    if (options?.method === 'POST') { writes++; throw new TypeError('Lost response') }
    if (path.endsWith('/setup')) throw failure(503)
    return { credentials: writes ? [key('possibly-created')] : [] }
  }), () => 1)
  assert.equal(await client.load(), true)
  assert.equal(await client.create(input()), false)
  assert.equal(client.outcomeUnknown.value, true)
  assert.equal(client.acknowledgeUnknown(), false)
  assert.equal(await client.load(), true)
  assert.equal(client.setup.value, null)
  assert.equal(client.credentials.value[0]?.id, 'possibly-created')
  assert.equal(client.reconciliationReady.value, true)
  assert.equal(await client.create(input()), false)
  assert.equal(client.acknowledgeUnknown(), true)
  assert.equal(client.outcomeUnknown.value, false)
  assert.equal(writes, 1, 'Refreshing or acknowledging never retries a POST')
  client.dispose()
})

test('healthy MCP setup cannot enable mutations after credential metadata fails to refresh', async () => {
  let metadataFails = false, writes = 0
  const client = createCredentialClient(request(async (path, options) => {
    if (options) { writes++; return created() }
    if (path.endsWith('/credentials') && metadataFails) throw failure(503)
    return read(path, [key()])
  }), () => 1)
  assert.equal(await client.load(), true)
  metadataFails = true
  assert.equal(await client.load(), false)
  assert.deepEqual(client.setup.value, setup)
  assert.equal(client.metadataLoaded.value, false)
  assert.equal(await client.create(input()), false)
  assert.equal(await client.revoke('synthetic-key'), false)
  assert.equal(writes, 0)
  client.dispose()
})

test('setup access rejection clears secrets immediately and late metadata cannot reactivate management', async () => {
  for (const status of [401, 403, 404]) {
    const response = deferred<{ credentials: DeveloperCredential[] }>()
    let rejected = false
    const client = createCredentialClient(request(async (path, options) => {
      if (options) return created()
      if (rejected) {
        if (path.endsWith('/setup')) throw failure(status)
        return response.promise
      }
      return read(path, [key()])
    }), () => 1)
    await client.load(); await client.create(input())
    rejected = true
    const loading = client.load()
    await Promise.resolve()
    assert.equal(client.revealed.value, null)
    assert.deepEqual(client.credentials.value, [])
    assert.equal(client.setup.value, null)
    assert.equal(client.metadataLoaded.value, false)
    response.resolve({ credentials: [key('late-key')] })
    assert.equal(await loading, false)
    assert.equal(client.metadataLoaded.value, false)
    assert.deepEqual(client.credentials.value, [])
    assert.equal(await client.create(input()), false)
    assert.equal(await client.revoke('late-key'), false)
    assert.equal(client.unavailable.value, status === 404)
    client.dispose()
  }
})

test('invalid form values never reach the credential creation endpoint', async () => {
  let writes = 0
  const client = createCredentialClient(request(async (path, options) => {
    if (options) { writes++; return created() }
    return read(path)
  }), () => 1)
  await client.load()
  for (const invalid of [
    { ...input(), name: '  ' }, { ...input(), name: 'x'.repeat(81) },
    { ...input(), scopes: [] }, { ...input(), expiresInDays: 0 },
    { ...input(), expiresInDays: 91 }, { ...input(), expiresInDays: 1.5 },
    { ...input(), scopes: ['generations:write'] as unknown as CreateCredentialInput['scopes'] },
  ]) assert.equal(await client.create(invalid), false)
  assert.equal(writes, 0)
  client.dispose()
})

test('lost create responses require successful refresh and explicit acknowledgement before another POST', async () => {
  let writes = 0, refreshFails = false
  const client = createCredentialClient(request(async (path, options) => {
    if (options?.method === 'POST') { writes++; throw new TypeError('Network interrupted') }
    if (refreshFails) throw failure(503)
    return read(path, writes ? [key('possibly-created')] : [])
  }), () => 1)
  await client.load()
  assert.equal(await client.create(input()), false)
  assert.equal(client.outcomeUnknown.value, true)
  assert.equal(client.revealed.value, null)
  assert.equal(client.acknowledgeUnknown(), false)
  assert.equal(await client.create(input()), false)
  assert.equal(writes, 1)
  refreshFails = true
  assert.equal(await client.load(), false)
  assert.equal(client.reconciliationReady.value, false)
  assert.equal(client.acknowledgeUnknown(), false)
  assert.equal(client.outcomeUnknown.value, true)
  refreshFails = false
  assert.equal(await client.load(), true)
  assert.equal(client.credentials.value[0]?.id, 'possibly-created')
  assert.equal(client.reconciliationReady.value, true)
  assert.equal(await client.create(input()), false)
  assert.equal(client.acknowledgeUnknown(), true)
  assert.equal(client.outcomeUnknown.value, false)
  assert.equal(await client.create(input()), false)
  assert.equal(writes, 2, 'Only explicit create after reconciliation sends a second POST')
  client.dispose()
})

test('malformed successful creation is uncertain; definitive 4xx rejection is not', async () => {
  let badResult: unknown = {}
  const client = createCredentialClient(request(async (path, options) => {
    if (options) {
      if (badResult instanceof Error) throw badResult
      return badResult
    }
    return read(path)
  }), () => 1)
  await client.load()
  assert.equal(await client.create(input()), false)
  assert.equal(client.outcomeUnknown.value, true)
  await client.load(); client.acknowledgeUnknown()
  badResult = failure(400, 'invalid_credential')
  assert.equal(await client.create(input()), false)
  assert.equal(client.outcomeUnknown.value, false)
  assert.match(client.error.value, /name, permissions and expiry/)
  assert.ok(!client.error.value.includes('raw server'))
  client.dispose()
})

test('session changes immediately erase displayed keys and discard older success/error responses', async () => {
  const session = shallowRef(1)
  const oldResponse = deferred<CreatedCredential>()
  const newResponse = deferred<CreatedCredential>()
  let writes = 0
  const client = createCredentialClient(request(async (path, options) => {
    if (options) return ++writes === 1 ? oldResponse.promise : newResponse.promise
    return read(path, [key('visible-before-switch')])
  }), () => session.value)
  await client.load()
  const old = client.create(input())
  session.value++
  assert.equal(client.setup.value, null)
  assert.equal(client.setupError.value, '')
  assert.equal(client.metadataLoaded.value, false)
  assert.deepEqual(client.credentials.value, [])
  assert.equal(client.busy.value, false)
  await client.load()
  const next = client.create(input())
  oldResponse.resolve(created('old-session-secret'))
  assert.equal(await old, false)
  assert.equal(client.busy.value, true, 'Old finally cannot unlock the new session mutation')
  assert.equal(client.revealed.value, null)
  newResponse.resolve(created('current-session-key'))
  assert.equal(await next, true)
  assert.equal(client.revealed.value?.credential.id, 'current-session-key')
  session.value++
  assert.equal(client.revealed.value, null)
  assert.deepEqual(client.credentials.value, [])
  client.dispose()
})

test('dispose clears private state and prevents late requests from repopulating it', async () => {
  const response = deferred<CreatedCredential>()
  let writes = 0
  const client = createCredentialClient(request(async (path, options) => {
    if (options) { writes++; return response.promise }
    return read(path, [key()])
  }), () => 1)
  await client.load()
  const pending = client.create(input())
  client.dispose()
  assert.equal(client.setup.value, null)
  assert.equal(client.setupError.value, '')
  assert.equal(client.metadataLoaded.value, false)
  assert.deepEqual(client.credentials.value, [])
  response.reject(new Error('Late failure'))
  assert.equal(await pending, false)
  assert.equal(client.error.value, '')
  assert.equal(client.outcomeUnknown.value, false)
  assert.equal(client.busy.value, false)
  assert.equal(await client.load(), false)
  assert.equal(await client.create(input()), false)
  assert.equal(await client.revoke('synthetic-key'), false)
  assert.equal(writes, 1)
})

test('revocation hides the revealed secret immediately and an uncertain DELETE can be retried safely', async () => {
  const response = deferred<unknown>()
  let deletes = 0
  const client = createCredentialClient(request(async (path, options) => {
    if (options?.method === 'POST') return created()
    if (options?.method === 'DELETE') {
      deletes++
      assert.equal(path, '/api/developer/credentials/synthetic-key')
      return deletes === 1 ? response.promise : { revoked: true, id: 'synthetic-key' }
    }
    return read(path)
  }), () => 1)
  await client.load(); await client.create(input())
  const pending = client.revoke('synthetic-key')
  assert.equal(client.revealed.value, null)
  assert.equal(await client.revoke('synthetic-key'), false)
  response.reject(new TypeError('Network interrupted'))
  assert.equal(await pending, false)
  assert.match(client.error.value, /Revocation is not confirmed/)
  assert.equal(client.credentials.value[0]?.revokedAt, null)
  assert.equal(await client.revoke('synthetic-key'), true)
  assert.equal(client.error.value, '')
  assert.ok(client.credentials.value[0]?.revokedAt)
  assert.equal(deletes, 2)
  client.dispose()
})

test('a failed permission refresh clears previously visible private data and uses safe actionable messages', async () => {
  for (const [status, code, expected] of [
    [401, undefined, /Sign in again/], [403, 'legal_acceptance_required', /review the current legal/],
    [403, 'account_blocked', /blocked/], [403, undefined, /verified Clerk/], [404, undefined, /not available/],
  ] as const) {
    let rejected = false
    const client = createCredentialClient(request(async (path, options) => {
      if (rejected) throw failure(status, code)
      return options ? created() : read(path)
    }), () => 1)
    await client.load(); await client.create(input())
    rejected = true
    assert.equal(await client.load(), false)
    assert.equal(client.setup.value, null)
    assert.deepEqual(client.credentials.value, [])
    assert.equal(client.revealed.value, null)
    assert.match(client.error.value, expected)
    assert.equal(client.unavailable.value, status === 404)
    client.dispose()
  }
})

test('a refreshed externally revoked credential cannot retain its one-time secret', async () => {
  let revoked = false
  const client = createCredentialClient(request(async (path, options) => {
    if (options) return created()
    return read(path, [{ ...key(), revokedAt: revoked ? '2026-11-24T12:30:00Z' : null }])
  }), () => 1)
  await client.load(); await client.create(input())
  revoked = true
  assert.equal(await client.load(), true)
  assert.equal(client.revealed.value, null)
  client.dispose()
})
