import { computed, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { useWorkspaceStore } from '~/stores/workspace'
import type { VerificationState } from '~/entities/identity/types'

const demoState = (): VerificationState => ({ status: 'not_started', mode: 'mock', provider: 'mock', emulatedProvider: 'kycaid',
  sessionId: null, approvedAt: null, canStart: true, canCreateReal: false, isMock: true })

/** Account-level state. A page never grants approval or selects an owner. */
export const useIdentityStore = defineStore('identity', () => {
  const workspace = useWorkspaceStore()
  const verification = shallowRef<VerificationState | null>(null)
  const busy = shallowRef(false)
  const error = shallowRef('')
  let epoch = 0
  let running: Promise<boolean> | null = null
  const canCreateReal = computed(() => verification.value?.canCreateReal === true)
  function reset() {
    epoch++
    running = null
    busy.value = false
    error.value = ''
    verification.value = null
  }
  watch(() => [workspace.sessionVersion, workspace.userId, workspace.live], reset, { flush: 'sync' })

  async function run(operation: 'load' | 'start' | 'complete'): Promise<boolean> {
    if (running) return running
    const current = epoch
    const session = workspace.sessionVersion
    busy.value = true
    error.value = ''
    const task = (async () => {
      try {
        let value: VerificationState
        if (!workspace.live) {
          value = verification.value ?? demoState()
          if (operation === 'start' && !value.canCreateReal) value = { ...value, status: 'pending', sessionId: value.sessionId ?? crypto.randomUUID(), canStart: false }
          if (operation === 'complete') {
            if (value.status !== 'pending' || !value.sessionId) throw new Error('Start verification before completing the test.')
            value = { ...value, status: 'approved', approvedAt: Date.now(), canCreateReal: true, canStart: false }
          }
        } else {
          const path = '/api/identity/verification'
          if (operation === 'load') value = (await workspace.request<{ verification: VerificationState }>(path)).verification
          else {
            const id = verification.value?.sessionId
            if (operation === 'complete' && !id) throw new Error('Start verification before completing the test.')
            value = (await workspace.mutate<{ verification: VerificationState }>(
              operation === 'start' ? 'identity:start' : `identity:complete:${id}`,
              operation === 'start' ? `${path}/sessions` : `${path}/sessions/${encodeURIComponent(id!)}/mock-complete`,
              { method: 'POST', body: { clientMutationId: crypto.randomUUID() } },
            )).verification
          }
          workspace.assertSession(session)
        }
        if (current !== epoch) return false
        // A current-account read confirms the uncertain Start reached a session.
        // Do not replay that old receipt when retrying a later rejected attempt.
        if (workspace.live && operation === 'load' && value.sessionId) workspace.forgetMutation('identity:start')
        verification.value = value
        return true
      } catch (cause) {
        if (current !== epoch) return false
        error.value = cause instanceof Error ? cause.message : 'Could not load verification. Try again.'
        return false
      } finally {
        if (current === epoch) { busy.value = false; running = null }
      }
    })()
    running = task
    // Demo operations can finish synchronously; keep the same lifecycle as a request.
    void task.finally(() => { if (current === epoch && running === task) running = null })
    return task
  }
  return { verification, busy, error, canCreateReal, reset,
    load: () => run('load'), start: () => run('start'), completeMock: () => run('complete') }
})
