import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, request, type RequestOptions } from 'node:http'
import { join } from 'node:path'
import { createApp, defineEventHandler, toNodeListener } from 'h3'
import { assertDeveloperApiEnabled } from '../../server/utils/developer-auth'
import { createDeveloperDevIngress } from '../../server/utils/developer-local'

const proofHeader = 'x-vela-internal-dev-loopback'
const proofEnvironment = 'VELA_INTERNAL_DEV_LOOPBACK_PROOF'

function send(target: RequestOptions, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; body: string; cache: string | undefined }>((resolve, reject) => {
    const req = request({ ...target, path: '/api/developer/setup', headers: { host: '127.0.0.1:3457', ...headers } }, response => {
      let body = ''
      response.setEncoding('utf8')
      response.on('data', chunk => { body += chunk })
      response.on('end', () => resolve({ status: response.statusCode!, body, cache: response.headers['cache-control'] }))
      response.on('error', reject)
    })
    req.on('error', reject)
    req.end()
  })
}

test('development ingress proves the original loopback peer across a genuine Unix proxy without trusting caller headers', async () => {
  const envKeys = ['NODE_ENV', 'VELA_DEVELOPER_API_ENABLED', 'NITRO_DEV_WORKER_ID', proofEnvironment] as const
  const saved = Object.fromEntries(envKeys.map(key => [key, process.env[key]]))
  const directory = await mkdtemp('/tmp/vela-dev-loopback-')
  const socketPath = join(directory, 'worker.sock')
  const workerApp = createApp({ debug: false })
  workerApp.use(defineEventHandler(event => {
    assertDeveloperApiEnabled(event)
    return { guarded: true }
  }))
  const worker = createServer(toNodeListener(workerApp))
  const tcpWorker = createServer(toNodeListener(workerApp))
  const ingressApp = createApp({ debug: false })
  const ingress = createServer(toNodeListener(ingressApp))
  try {
    process.env.NODE_ENV = 'development'
    process.env.VELA_DEVELOPER_API_ENABLED = 'true'
    delete process.env.NITRO_DEV_WORKER_ID
    const handler = createDeveloperDevIngress()
    const proof = process.env[proofEnvironment]!
    assert.match(proof, /^[a-f0-9]{64}$/)
    ingressApp.use(defineEventHandler(event => {
      // Synthetic remote peer fixture at the TCP boundary; never used by production code.
      if (event.node.req.headers['x-test-remote-peer'])
        Object.defineProperty(event.node.req.socket, 'remoteAddress', { value: '203.0.113.7' })
    }))
    ingressApp.use('/api/developer', handler)
    ingressApp.use(defineEventHandler(event => new Promise<void>((resolve, reject) => {
      const upstream = request({ socketPath, path: '/api/developer/setup', headers: event.node.req.headers }, response => {
        event.node.res.writeHead(response.statusCode!, response.headers)
        response.pipe(event.node.res)
        response.on('end', resolve)
        response.on('error', reject)
      })
      upstream.on('error', reject)
      upstream.end()
    })))
    worker.listen(socketPath)
    await once(worker, 'listening')
    tcpWorker.listen(0, '127.0.0.1')
    await once(tcpWorker, 'listening')
    ingress.listen(0, '127.0.0.1')
    await once(ingress, 'listening')
    const tcp = { hostname: '127.0.0.1', port: (ingress.address() as { port: number }).port }
    const fallback = { hostname: '127.0.0.1', port: (tcpWorker.address() as { port: number }).port }
    const assertResponse = (response: Awaited<ReturnType<typeof send>>, status: number) => {
      assert.equal(response.status, status)
      assert.equal(response.cache, 'private, no-store')
      assert.ok(!response.body.includes(proof), 'Private transport proof must never enter a response')
    }
    assertResponse(await send(tcp), 200)
    assertResponse(await send(fallback), 200)
    process.env.NITRO_DEV_WORKER_ID = 'synthetic-worker'
    assertResponse(await send(fallback, { [proofHeader]: proof, 'x-forwarded-for': '127.0.0.1' }), 404)
    assertResponse(await send(tcp), 200)
    assertResponse(await send(tcp, { [proofHeader]: 'caller-spoofed-proof' }), 200)
    const invalidProofs: Record<string, string>[] = [
      {}, { 'x-forwarded-for': '127.0.0.1' }, { [proofHeader]: '0'.repeat(64) },
      { [proofHeader]: 'é'.repeat(64) }, { [proofHeader]: `${proof}, ${proof}` },
    ]
    for (const headers of invalidProofs) assertResponse(await send({ socketPath }, headers), 404)
    assertResponse(await send({ socketPath }, { [proofHeader]: proof }), 200)
    assertResponse(await send(tcp, {
      host: 'external.example', 'x-forwarded-host': '127.0.0.1', 'x-forwarded-for': '127.0.0.1', [proofHeader]: proof,
    }), 404)
    assertResponse(await send(tcp, {
      'x-test-remote-peer': '1', 'x-forwarded-for': '127.0.0.1', [proofHeader]: proof,
    }), 404)
    process.env.VELA_DEVELOPER_API_ENABLED = 'false'
    assertResponse(await send(tcp), 404)
    process.env.VELA_DEVELOPER_API_ENABLED = 'true'
    process.env.NODE_ENV = 'production'
    assertResponse(await send(tcp), 404)
    assertResponse(await send({ socketPath }, { [proofHeader]: proof }), 404)
    assert.throws(createDeveloperDevIngress, /requires development mode/)
    process.env.NODE_ENV = 'development'
    delete process.env[proofEnvironment]
    assertResponse(await send(tcp), 404)
    assertResponse(await send({ socketPath }, { [proofHeader]: proof }), 404)
  } finally {
    for (const server of [ingress, worker, tcpWorker]) {
      server.closeAllConnections()
      if (server.listening) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    }
    await rm(directory, { recursive: true, force: true })
    for (const key of envKeys) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }
})
