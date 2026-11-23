import assert from 'node:assert/strict'
import test from 'node:test'
import { checkModelArkAccess } from '../../server/services/generation/modelark-access'
import { MODELARK_VIDEO_MODELS, MODELARK_IMAGE_MODEL } from '../../server/services/generation/modelark-models'

test('ModelArk diagnostics only read, filter each model, and never return private responses', async () => {
  const previous = { ...process.env }
  try {
    for (const key of Object.keys(process.env)) if (key.startsWith('ARK_')) delete process.env[key]
    process.env.ARK_API_KEY = 'synthetic-secret'
    process.env.VELA_GENERATION_ENABLED = 'false'
    let calls = 0
    const result = await checkModelArkAccess((async (input, options) => {
      calls++
      const url = new URL(String(input))
      assert.equal(url.origin, 'https://ark.ap-southeast.bytepluses.com')
      assert.equal(options?.method, 'GET')
      assert.equal(options?.body, undefined)
      assert.equal(options?.redirect, 'error')
      assert.equal((options?.headers as Record<string, string>).Authorization, 'Bearer synthetic-secret')
      if (url.pathname.endsWith('/models')) return Response.json({ data: [{ id: MODELARK_IMAGE_MODEL }, ...MODELARK_VIDEO_MODELS.map(m => ({ id: m.providerModel }))] })
      assert.equal(url.pathname, '/api/v3/contents/generations/tasks')
      assert.equal(url.searchParams.get('page_size'), '1')
      assert.equal(url.searchParams.get('filter.model'), MODELARK_VIDEO_MODELS[calls - 2]?.providerModel)
      return Response.json({ total: 1, items: [{ id: 'private-task', prompt: 'private-prompt', content: { video_url: 'https://private-result.test/' } }] })
    }) as typeof fetch)
    assert.equal(calls, 6)
    assert.equal(result.catalog.ok, true)
    assert.equal(result.models.every(m => m.visible && m.configured), true)
    assert.equal(result.models.filter(m => m.taskRead?.ok).length, 5)
    assert.doesNotMatch(JSON.stringify(result), /synthetic-secret|private-/)

    const rejected = await checkModelArkAccess((async () => Response.json({ error: { message: 'synthetic-secret' } }, { status: 401 })) as typeof fetch)
    assert.equal(rejected.catalog.ok, false)
    assert.equal(rejected.models.every(m => m.visible === null), true)
    assert.doesNotMatch(JSON.stringify(rejected), /synthetic-secret/)
    const malformed = await checkModelArkAccess((async () => Response.json({ data: 'invalid', items: 'invalid' })) as typeof fetch)
    assert.equal(malformed.catalog.ok, false)
    assert.equal(malformed.models.filter(m => m.taskRead?.ok).length, 0)

    process.env.ARK_BASE_URL = 'https://untrusted.test/api/v3'
    await assert.rejects(checkModelArkAccess((async () => { throw new Error('must not be called') }) as typeof fetch), /modelark_connection_not_configured/)
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key]
    Object.assign(process.env, previous)
  }
})
