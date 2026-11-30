import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { createApp, defineEventHandler, toNodeListener } from 'h3'
import { rethrowStorageError } from '../../server/services/storage-errors'

test('storage authentication failures expose a retryable service error, never a user login error', async () => {
  const app = createApp()
  app.use(defineEventHandler(() => {
    const error = new Error('Expired private AWS session with credential secret-fixture')
    error.name = 'CredentialsProviderError'
    rethrowStorageError(error)
  }))
  const server = createServer(toNodeListener(app))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address() as { port: number }
    const response = await fetch(`http://127.0.0.1:${address.port}`)
    assert.equal(response.status, 503)
    const body = await response.text()
    const data = JSON.parse(body)
    assert.equal(data.data.code, 'storage_unavailable')
    assert.equal(data.data.message, 'Image storage is temporarily unavailable. Please try again shortly.')
    assert.doesNotMatch(body, /secret-fixture|AWS session|CredentialsProviderError|Sign in/)
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('storage error handling preserves non-authentication failures and maps provider expiry variants', () => {
  for (const name of ['ExpiredToken', 'ExpiredTokenException', 'InvalidAccessKeyId', 'InvalidToken', 'SignatureDoesNotMatch', 'AccessDenied']) {
    assert.throws(() => rethrowStorageError(Object.assign(new Error('private detail'), { name })),
      (error: any) => error.statusCode === 503 && error.data.code === 'storage_unavailable')
  }
  const uncertain = Object.assign(new Error('Connection lost after write'), { name: 'TimeoutError' })
  assert.throws(() => rethrowStorageError(uncertain), (error) => error === uncertain)
  const missing = Object.assign(new Error('Missing object'), { name: 'NoSuchKey' })
  assert.throws(() => rethrowStorageError(missing), (error) => error === missing)
})
