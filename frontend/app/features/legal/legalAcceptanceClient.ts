import { readonly, shallowRef } from 'vue'
import type { LegalAcceptanceInput, LegalAcceptanceStatus } from '../../entities/legal/acceptance'
import type { WorkspaceApi } from '../../shared/api/workspace'

type SubmissionResult = 'accepted' | 'stale' | 'failed' | 'ignored'

/** Owns only the confirmation request; the workspace gate reloads the current release. */
export function createLegalAcceptanceClient(
  request: WorkspaceApi['request'],
  sessionVersion: () => number,
) {
  const pending = shallowRef(false)
  const error = shallowRef('')
  let epoch = 0
  let completed = false

  function clear() {
    ++epoch
    pending.value = false
    error.value = ''
    completed = false
  }

  async function submit(status: LegalAcceptanceStatus, checked: boolean): Promise<SubmissionResult> {
    if (pending.value || completed) return 'ignored'
    if (!checked) {
      error.value = 'Select the checkbox before continuing.'
      return 'failed'
    }
    if (!status.required || !status.mode) {
      error.value = 'Check the latest documents before continuing.'
      return 'stale'
    }
    const current = ++epoch
    const session = sessionVersion()
    const isCurrent = () => current === epoch && session === sessionVersion()
    const body: LegalAcceptanceInput = {
      version: status.release.version,
      contentHash: status.release.contentHash,
      accepted: true,
    }
    pending.value = true
    error.value = ''
    try {
      const saved = await request<LegalAcceptanceStatus>('/api/legal/acceptance', { method: 'POST', body })
      if (!isCurrent()) return 'ignored'
      if (saved.required || saved.release.contentHash !== body.contentHash) return 'stale'
      completed = true
      return 'accepted'
    } catch (cause) {
      if (!isCurrent()) return 'ignored'
      if ((cause as { status?: number })?.status === 409) return 'stale'
      error.value = cause instanceof Error ? cause.message : 'Could not save your confirmation. Please try again.'
      return 'failed'
    } finally {
      if (isCurrent()) pending.value = false
    }
  }

  return { pending: readonly(pending), error: readonly(error), submit, clear }
}
