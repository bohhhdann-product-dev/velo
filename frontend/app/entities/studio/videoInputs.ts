/** Verified ModelArk video families. Unknown models and Voplica fail closed.
 * https://docs.byteplus.com/en/docs/ModelArk/create-video-generation-task-api
 * https://docs.byteplus.com/en/docs/ModelArk/seedance-2-0
 */
export const SEEDANCE_VIDEO_MODELS = new Set([
  'seedance-2-5', 'seedance-2-5-flash', 'seedance-2-0', 'seedance-2-0-fast', 'seedance-2-0-mini',
])

export interface VideoInput { key: string; slot?: 'start' | 'end' }

/** Start then references then end, with the same asset using one omni slot.
 * Exact start/end mode intentionally retains both roles, even for one image.
 * Callers supply durable media identity, never a displayed URL or card position.
 */
export function videoInputPlan<T extends VideoInput>(inputs: T[]) {
  const start = inputs.find(input => input.slot === 'start')
  const end = inputs.find(input => input.slot === 'end')
  const references = inputs.filter(input => !input.slot)
  const approximate = Boolean((start || end) && (references.length || !start))
  const ordered = [...(start ? [start] : []), ...references, ...(end ? [end] : [])]
  const result = start && !references.length ? ordered
    : ordered.filter((input, index) => ordered.findIndex(other => other.key === input.key) === index)
  const indexOf = (input: T | undefined) => input ? result.findIndex(item => item.key === input.key) + 1 : undefined
  return { inputs: result, approximate, startIndex: indexOf(start), endIndex: indexOf(end) }
}
