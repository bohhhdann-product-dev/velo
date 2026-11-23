import { createHash, createHmac } from 'node:crypto'

const HOST = 'ark.ap-southeast-1.byteplusapi.com'
const REGION = 'ap-southeast-1'
const VERSION = '2024-01-01'
const READ_ACTIONS = ['ListModelActivations', 'ListAssetGroups', 'ListAssets', 'GetAsset'] as const
export type ModelArkReadAction = typeof READ_ACTIONS[number]
interface ControlCredentials { accessKeyId: string; secretAccessKey: string }
type JsonObject = Record<string, unknown>

/** Provider messages and transport exceptions can contain request data; retain only a safe code. */
export class ModelArkControlFailure extends Error {
  constructor(readonly code: string, readonly status: number | null = null) {
    super(code)
    this.name = 'ModelArkControlFailure'
  }
}

function requireAction(action: string): asserts action is ModelArkReadAction {
  if (!(READ_ACTIONS as readonly string[]).includes(action)) throw new ModelArkControlFailure('unsupported_action')
}
function requireCredentials(credentials: ControlCredentials): ControlCredentials {
  const accessKeyId = credentials.accessKeyId.trim()
  const secretAccessKey = credentials.secretAccessKey.trim()
  if (!accessKeyId || !secretAccessKey) throw new ModelArkControlFailure('control_not_configured')
  return { accessKeyId, secretAccessKey }
}
function object(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : undefined
}
const hash = (value: string) => createHash('sha256').update(value).digest('hex')

/** Pure BytePlus OpenAPI signer. The target and allowed read actions cannot be overridden. */
export function buildModelArkControlRequest(action: ModelArkReadAction, input: JsonObject,
  suppliedCredentials: ControlCredentials, now = new Date()): { url: string; init: RequestInit } {
  requireAction(action)
  const credentials = requireCredentials(suppliedCredentials)
  if (!object(input) || !Number.isFinite(now.getTime())) throw new ModelArkControlFailure('invalid_request')
  let body: string
  try { body = JSON.stringify(input) }
  catch { throw new ModelArkControlFailure('invalid_request') }
  const timestamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  const date = timestamp.slice(0, 8)
  const payloadHash = hash(body)
  const query = `Action=${action}&Version=${VERSION}`
  const signedHeaders = 'content-type;host;x-content-sha256;x-date'
  const canonicalHeaders = `content-type:application/json\nhost:${HOST}\nx-content-sha256:${payloadHash}\nx-date:${timestamp}\n`
  const canonicalRequest = ['POST', '/', query, canonicalHeaders, signedHeaders, payloadHash].join('\n')
  const scope = `${date}/${REGION}/ark/request`
  const stringToSign = ['HMAC-SHA256', timestamp, scope, hash(canonicalRequest)].join('\n')
  let signingKey: Buffer = Buffer.from(credentials.secretAccessKey)
  for (const part of [date, REGION, 'ark', 'request']) signingKey = createHmac('sha256', signingKey).update(part).digest()
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex')
  return {
    url: `https://${HOST}/?${query}`,
    init: { method: 'POST', redirect: 'error', body,
      headers: { 'content-type': 'application/json', 'x-content-sha256': payloadHash, 'x-date': timestamp,
        Authorization: `HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}` } },
  }
}

function providerCode(value: unknown, credentials: ControlCredentials): string {
  if (typeof value !== 'string' || !/^[\w.-]{1,100}$/.test(value)
    || value.includes(credentials.accessKeyId) || value.includes(credentials.secretAccessKey)) return 'control_provider_error'
  return value
}

/** These OpenAPI reads use POST transport; none of the allowed actions creates or updates a resource. */
export function modelArkControlClient(fetcher: typeof fetch = fetch) {
  return {
    async call(action: ModelArkReadAction, input: JsonObject = {}): Promise<JsonObject> {
      requireAction(action)
      const credentials = requireCredentials({ accessKeyId: process.env.ARK_ACCESS_KEY_ID ?? '',
        secretAccessKey: process.env.ARK_SECRET_ACCESS_KEY ?? '' })
      const request = buildModelArkControlRequest(action, input, credentials)
      let response: Response
      try { response = await fetcher(request.url, { ...request.init, signal: AbortSignal.timeout(15_000) }) }
      catch { throw new ModelArkControlFailure('control_connection_failed') }
      let body: JsonObject | undefined
      try { body = object(await response.json()) }
      catch { throw new ModelArkControlFailure('control_invalid_response', response.status) }
      const error = object(object(body?.ResponseMetadata)?.Error)
      if (!response.ok || error)
        throw new ModelArkControlFailure(providerCode(error?.Code, credentials), response.status)
      const result = object(body?.Result)
      if (!result) throw new ModelArkControlFailure('control_invalid_response', response.status)
      return result
    },
  }
}
