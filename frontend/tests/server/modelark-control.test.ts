import assert from 'node:assert/strict'
import test from 'node:test'
import { buildModelArkControlRequest, modelArkControlClient, ModelArkControlFailure, type ModelArkReadAction } from '../../server/services/generation/modelark-control'

const credentials = { accessKeyId: 'fixture-access-id', secretAccessKey: 'fixture-secret-do-not-use' }
const timestamp = new Date('2026-11-23T12:00:00.000Z')

async function withCredentials(run: () => Promise<void>) {
  const saved = [process.env.ARK_ACCESS_KEY_ID, process.env.ARK_SECRET_ACCESS_KEY]
  process.env.ARK_ACCESS_KEY_ID = credentials.accessKeyId
  process.env.ARK_SECRET_ACCESS_KEY = credentials.secretAccessKey
  try { await run() }
  finally {
    for (const [index, key] of ['ARK_ACCESS_KEY_ID', 'ARK_SECRET_ACCESS_KEY'].entries()) {
      if (saved[index] === undefined) delete process.env[key]
      else process.env[key] = saved[index]
    }
  }
}

test('OpenAPI signer matches an independently calculated HMAC fixture on the fixed AP host', () => {
  const request = buildModelArkControlRequest('GetAsset', { Id: 'asset-fixture', ProjectName: 'default' }, credentials, timestamp)
  assert.equal(request.url, 'https://ark.ap-southeast-1.byteplusapi.com/?Action=GetAsset&Version=2024-01-01')
  assert.equal(request.init.method, 'POST')
  assert.equal(request.init.redirect, 'error')
  assert.equal(request.init.body, '{"Id":"asset-fixture","ProjectName":"default"}')
  const headers = new Headers(request.init.headers)
  assert.equal(headers.get('x-date'), '20261123T120000Z')
  assert.equal(headers.get('x-content-sha256'), 'cdce265ac7ba5ab1749c48bb4a1e4ebe87ba610d1ca26576a645013da1265c30')
  assert.equal(headers.get('authorization'), 'HMAC-SHA256 Credential=fixture-access-id/20261123/ap-southeast-1/ark/request, SignedHeaders=content-type;host;x-content-sha256;x-date, Signature=4a624cd806b4368b9df571f4fa5730122f8c8663e00ebc8e8dd8f0fa8ea9a77c')
  assert.equal(headers.has('host'), false, 'Fetch derives Host from the fixed URL')
  assert.equal(JSON.stringify(request).includes(credentials.secretAccessKey), false)
  const changed = buildModelArkControlRequest('GetAsset', { Id: 'other' }, credentials, timestamp)
  assert.notEqual(new Headers(changed.init.headers).get('authorization'), headers.get('authorization'))
})

test('control client allows exactly four reads, signs the body and returns only Result', async () => withCredentials(async () => {
  const calls: string[] = []
  const client = modelArkControlClient((async (input, init) => {
    const url = new URL(String(input))
    assert.equal(url.origin, 'https://ark.ap-southeast-1.byteplusapi.com')
    calls.push(url.searchParams.get('Action')!)
    assert.equal(init?.method, 'POST')
    assert.equal(init?.redirect, 'error')
    assert.ok(init?.signal)
    assert.equal(init.signal.aborted, false)
    assert.deepEqual(JSON.parse(String(init.body)), { ProjectName: 'default' })
    assert.match(new Headers(init.headers).get('authorization')!, /^HMAC-SHA256 Credential=fixture-access-id\//)
    assert.equal(JSON.stringify(init).includes(credentials.secretAccessKey), false)
    return Response.json({ ResponseMetadata: { RequestId: 'not-returned' }, Result: { Items: [] } })
  }) as typeof fetch)
  for (const action of ['ListModelActivations', 'ListAssetGroups', 'ListAssets', 'GetAsset'] as const)
    assert.deepEqual(await client.call(action, { ProjectName: 'default' }), { Items: [] })
  assert.deepEqual(calls, ['ListModelActivations', 'ListAssetGroups', 'ListAssets', 'GetAsset'])
}))

test('unknown actions and absent credentials fail before any request', async () => withCredentials(async () => {
  let calls = 0
  const client = modelArkControlClient((async () => { calls++; throw new Error('Must not send') }) as typeof fetch)
  for (const action of ['CreateAsset', 'DeleteAsset', 'GetAsset&Action=CreateAsset', 'listassets']) {
    assert.throws(() => buildModelArkControlRequest(action as ModelArkReadAction, {}, credentials), { code: 'unsupported_action' })
    await assert.rejects(client.call(action as ModelArkReadAction), { code: 'unsupported_action' })
  }
  process.env.ARK_ACCESS_KEY_ID = ' '
  await assert.rejects(client.call('ListAssets'), { code: 'control_not_configured' })
  process.env.ARK_ACCESS_KEY_ID = credentials.accessKeyId
  process.env.ARK_SECRET_ACCESS_KEY = ''
  await assert.rejects(client.call('ListAssetGroups'), { code: 'control_not_configured' })
  assert.equal(calls, 0)
}))

test('control failures expose only safe codes/status and never retry or disclose credentials/messages', async () => withCredentials(async () => {
  const outcomes = [
    { name: 'network', expected: 'control_connection_failed', status: null },
    { name: 'invalid-json', expected: 'control_invalid_response', status: 200 },
    { name: 'no-result', expected: 'control_invalid_response', status: 200 },
    { name: 'business-error', expected: 'AccessDenied', status: 200 },
    { name: 'throttle', expected: 'Throttling', status: 429 },
    { name: 'secret-code', expected: 'control_provider_error', status: 403 },
    { name: 'id-code', expected: 'control_provider_error', status: 403 },
  ]
  for (const outcome of outcomes) {
    let calls = 0
    const client = modelArkControlClient((async () => {
      calls++
      if (outcome.name === 'network') throw new Error(`Do not disclose ${credentials.secretAccessKey}`)
      if (outcome.name === 'invalid-json') return new Response('not json')
      if (outcome.name === 'no-result') return Response.json({ ResponseMetadata: {} })
      const Code = outcome.name === 'business-error' ? 'AccessDenied' : outcome.name === 'throttle' ? 'Throttling'
        : outcome.name === 'secret-code' ? credentials.secretAccessKey : credentials.accessKeyId
      return Response.json({ ResponseMetadata: { Error: { Code, Message: `Private provider message ${credentials.secretAccessKey}` } } }, { status: outcome.status! })
    }) as typeof fetch)
    await assert.rejects(client.call('ListAssets'), error => {
      assert.ok(error instanceof ModelArkControlFailure)
      assert.equal(error.code, outcome.expected)
      assert.equal(error.status, outcome.status)
      assert.equal(error.message, outcome.expected)
      const rendered = `${error.stack}\n${JSON.stringify(error)}`
      assert.equal(rendered.includes(credentials.secretAccessKey), false)
      assert.equal(rendered.includes(credentials.accessKeyId), false)
      assert.equal(rendered.includes('Private provider message'), false)
      assert.equal('cause' in error, false)
      return true
    })
    assert.equal(calls, 1, 'Even a read has no hidden SDK retry')
  }
}))
