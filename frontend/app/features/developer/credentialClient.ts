import { readonly, shallowRef, watch } from 'vue'
import { DEVELOPER_SCOPES, type CreateCredentialInput, type CreatedCredential, type DeveloperCredential, type DeveloperSetup } from '../../entities/developer/types'

type Request = <T>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>
const credentialsPath = '/api/developer/credentials'

/** Private, session-scoped credential state. Creation is never automatically retried. */
export function createCredentialClient(request: Request, session: () => number) {
  const setup = shallowRef<DeveloperSetup | null>(null)
  const setupError = shallowRef('')
  const credentials = shallowRef<DeveloperCredential[]>([])
  const metadataLoaded = shallowRef(false)
  const revealed = shallowRef<CreatedCredential | null>(null)
  const loading = shallowRef(false)
  const busy = shallowRef(false)
  const error = shallowRef('')
  const unavailable = shallowRef(false)
  const outcomeUnknown = shallowRef(false)
  const reconciliationReady = shallowRef(false)
  let ownerSession = session()
  let epoch = 0
  let disposed = false

  function reset() {
    epoch++
    setup.value = null; setupError.value = ''; credentials.value = []; metadataLoaded.value = false; revealed.value = null
    loading.value = false; busy.value = false; error.value = ''; unavailable.value = false
    outcomeUnknown.value = false; reconciliationReady.value = false
  }
  function synchronize() {
    if (ownerSession !== session()) { reset(); ownerSession = session() }
    return !disposed
  }
  const stopSessionWatch = watch(session, synchronize, { flush: 'sync' })
  function guard() {
    const current = epoch, owner = ownerSession
    return () => synchronize() && current === epoch && owner === ownerSession
  }
  function message(cause: unknown) {
    const response = cause as { status?: number; code?: string } | null
    if (response?.status === 401) return 'Your session expired. Sign in again.'
    if (response?.code === 'legal_acceptance_required') return 'Reload Vela to review the current legal documents.'
    if (response?.code === 'account_blocked') return 'This account is blocked.'
    if (response?.status === 403) return 'This action requires an active account and verified Clerk sign-in.'
    if (response?.status === 404) return 'The developer API is not available in this environment.'
    if (response?.code === 'credential_limit') return 'The account has reached its API-key limit. Revoke unused active keys; the lifetime limit requires operator support.'
    if (response?.status === 429) return 'Too many requests. Wait before trying again.'
    if (response?.status === 400) return 'Check the key name, permissions and expiry, then try again.'
    if (response?.status === 503) return 'The developer API is temporarily unavailable. Check the server connection.'
    return 'Could not reach the developer API. Check your connection and try again.'
  }
  function accessFailure(cause: unknown) {
    const status = (cause as { status?: number } | null)?.status
    return status === 401 || status === 403 || status === 404
  }
  function handleError(cause: unknown) {
    const status = (cause as { status?: number } | null)?.status
    if (accessFailure(cause)) {
      setup.value = null; setupError.value = ''; credentials.value = []; metadataLoaded.value = false; revealed.value = null
    }
    unavailable.value = status === 404
    error.value = message(cause)
  }
  function definitiveRejection(cause: unknown) {
    const status = (cause as { status?: number } | null)?.status
    return Boolean(status && status >= 400 && status < 500 && status !== 408)
  }

  async function load(): Promise<boolean> {
    if (!synchronize() || loading.value || busy.value) return false
    const valid = guard()
    loading.value = true; error.value = ''; setupError.value = ''; metadataLoaded.value = false; reconciliationReady.value = false
    const rejectAccess = (cause: unknown): never => {
      // Erase private state as soon as either request rejects access, even if the other is still pending.
      if (valid() && accessFailure(cause)) handleError(cause)
      throw cause
    }
    try {
      const [connection, result] = await Promise.allSettled([
        request<DeveloperSetup>('/api/developer/setup').catch(rejectAccess),
        request<{ credentials: DeveloperCredential[] }>(credentialsPath).catch(rejectAccess),
      ])
      if (!valid()) return false
      for (const response of [result, connection]) {
        if (response.status === 'rejected' && accessFailure(response.reason)) {
          handleError(response.reason)
          return false
        }
      }
      if (connection.status === 'fulfilled' && connection.value) setup.value = connection.value
      else {
        setup.value = null
        setupError.value = 'Local MCP configuration is unavailable. API keys can still be managed here; retry setup after checking the local adapter.'
      }
      if (result.status === 'rejected') throw result.reason
      if (!Array.isArray(result.value?.credentials)) throw new Error('Invalid response')
      credentials.value = result.value.credentials
      metadataLoaded.value = true
      unavailable.value = false
      if (revealed.value) {
        const current = result.value.credentials.find(key => key.id === revealed.value!.credential.id)
        if (!current || current.revokedAt || Date.parse(current.expiresAt) <= Date.now()) revealed.value = null
      }
      reconciliationReady.value = outcomeUnknown.value
      return true
    } catch (cause) {
      if (valid()) handleError(cause)
      return false
    } finally { if (valid()) loading.value = false }
  }

  async function create(input: CreateCredentialInput): Promise<boolean> {
    if (!synchronize() || loading.value || busy.value || !metadataLoaded.value || outcomeUnknown.value) return false
    if (revealed.value) {
      error.value = 'Save or dismiss the current key before creating another.'
      return false
    }
    const body = { name: input.name.trim(), scopes: [...new Set(input.scopes)], expiresInDays: input.expiresInDays }
    if (!body.name || body.name.length > 80 || !body.scopes.length
      || body.scopes.some(scope => !DEVELOPER_SCOPES.some(item => item.id === scope))
      || !Number.isInteger(body.expiresInDays) || body.expiresInDays < 1 || body.expiresInDays > 90) {
      error.value = 'Provide a name, at least one permission and an expiry from 1 to 90 days.'
      return false
    }
    const valid = guard()
    busy.value = true; error.value = ''; reconciliationReady.value = false
    try {
      const result = await request<CreatedCredential>(credentialsPath, { method: 'POST', body })
      if (!valid()) return false
      if (!result?.credential?.id || !result.token || typeof result.token !== 'string') throw new Error('Invalid response')
      credentials.value = [result.credential, ...credentials.value.filter(key => key.id !== result.credential.id)]
      revealed.value = result
      return true
    } catch (cause) {
      if (!valid()) return false
      if (definitiveRejection(cause)) handleError(cause)
      else {
        outcomeUnknown.value = true
        error.value = 'The key may have been created, but its response was lost. Refresh the list and review or revoke the new key before creating another.'
      }
      return false
    } finally { if (valid()) busy.value = false }
  }

  async function revoke(id: string): Promise<boolean> {
    if (!synchronize() || loading.value || busy.value || !metadataLoaded.value) return false
    const credential = credentials.value.find(key => key.id === id)
    if (!credential) return false
    const valid = guard()
    busy.value = true; error.value = ''
    if (revealed.value?.credential.id === id) revealed.value = null
    try {
      const result = await request<{ revoked: boolean; id: string }>(`${credentialsPath}/${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!valid()) return false
      if (result?.revoked !== true || result.id !== id) throw new Error('Invalid response')
      credentials.value = credentials.value.map(key => key.id === id
        ? { ...key, revokedAt: key.revokedAt ?? new Date().toISOString() } : key)
      return true
    } catch (cause) {
      if (!valid()) return false
      if (definitiveRejection(cause)) handleError(cause)
      else error.value = 'Revocation is not confirmed. Retry Revoke for this key to confirm it safely.'
      return false
    } finally { if (valid()) busy.value = false }
  }

  function acknowledgeUnknown(): boolean {
    if (!synchronize() || loading.value || busy.value || !outcomeUnknown.value || !reconciliationReady.value) return false
    outcomeUnknown.value = false; reconciliationReady.value = false; error.value = ''
    return true
  }
  function dismissSecret() { revealed.value = null }
  function dispose() {
    disposed = true; stopSessionWatch(); reset()
  }
  return {
    setup: readonly(setup), setupError: readonly(setupError), credentials: readonly(credentials), metadataLoaded: readonly(metadataLoaded), revealed: readonly(revealed),
    loading: readonly(loading), busy: readonly(busy), error: readonly(error), unavailable: readonly(unavailable),
    outcomeUnknown: readonly(outcomeUnknown), reconciliationReady: readonly(reconciliationReady),
    load, create, revoke, acknowledgeUnknown, dismissSecret, dispose,
  }
}
