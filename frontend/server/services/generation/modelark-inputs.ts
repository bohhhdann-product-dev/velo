import { createError } from 'h3'
import { videoInputPlan } from '../../../app/entities/studio/videoInputs'
import { normalizeHandle } from '../../../app/entities/studio/mentions'
import type { GenerationReference } from './provider'

/** Number mentions after ordering/deduplication so every handle names the image
 * actually sent. Frame guidance in omni mode is approximate, never an exact role.
 */
export type ReferenceInput = GenerationReference & { handle?: string; generatedStill?: boolean }

export function stillGuidance(sources: ReferenceInput[], label: (source: ReferenceInput) => string) {
  const seen = new Set<string>()
  const labels = sources.flatMap(source => {
    if (!source.generatedStill || seen.has(source.assetId)) return []
    seen.add(source.assetId)
    return [label(source)]
  })
  return labels.length ? [`${labels.join(', ')} ${labels.length === 1 ? 'is an earlier generated image' : 'are earlier generated images'}. Preserve the people, their appearance and clothing, and the setting shown unless the prompt asks to change them.`] : []
}

export function modelArkInputs(prompt: string, sources: ReferenceInput[], video: boolean) {
  const plan = videoInputPlan(sources.map(source => ({ ...source, key: `${source.assetId}:${source.role === 'reference_video' ? 'video' : 'image'}`,
    slot: source.role === 'first_frame' ? 'start' as const : source.role === 'last_frame' ? 'end' as const : undefined })))
  const ordered = video ? plan.inputs : sources
  const characterVersions = new Map<string, string>()
  // Collapsing the same image must retain identity from every contributing
  // source. Exact frame roles and image inputs remain separate and keep theirs.
  if (video && ordered.length < sources.length) {
    for (const source of sources) {
      if (!source.characterVersionId) continue
      const previous = characterVersions.get(source.assetId)
      if (previous && previous !== source.characterVersionId) throw createError({
        statusCode: 400, statusMessage: 'Conflicting character references',
        data: { code: 'ambiguous_character_reference', message: 'This image is linked to multiple character versions. Use one character version for this image.' },
      })
      characterVersions.set(source.assetId, source.characterVersionId)
    }
  }
  const labelFor = (source: GenerationReference) => {
    const kind = source.role === 'reference_video' ? 'video' : 'image'
    const sameKind = ordered.filter(item => (item.role === 'reference_video') === (source.role === 'reference_video'))
    return `${kind} ${sameKind.findIndex(item => video && (plan.approximate || !sources.some(input => input.role === 'first_frame')) ? item.assetId === source.assetId : item.nodeId === source.nodeId && item.assetId === source.assetId && item.role === source.role) + 1}`
  }
  const indices = new Map(sources.filter(source => source.handle).map(source => [normalizeHandle(source.handle!), labelFor(source)]))
  const text = prompt.replace(/(^|[^\p{L}\p{M}\p{N}_@-])@([\p{L}\p{M}\p{N}_-]+)/gu,
    (match, boundary: string, handle: string) => indices.has(normalizeHandle(handle)) ? `${boundary}${indices.get(normalizeHandle(handle))}` : match).trim()
  const guidance = video && plan.approximate ? [
    plan.startIndex ? `${labelFor(ordered[plan.startIndex - 1]!)} is the first frame.`.replace(/^image/, 'Image') : '',
    plan.endIndex ? `${labelFor(ordered[plan.endIndex - 1]!)} is the last frame.`.replace(/^image/, 'Image') : '',
  ].filter(Boolean) : []
  const references: GenerationReference[] = ordered.map(source => {
    const characterVersionId = source.characterVersionId ?? characterVersions.get(source.assetId)
    return { nodeId: source.nodeId, assetId: source.assetId,
      ...(characterVersionId ? { characterVersionId } : {}),
      ...(source.durationS ? { durationS: source.durationS } : {}),
      role: video && plan.approximate && source.role !== 'reference_video' ? 'reference_image' : source.role }
  })
  return { references, prompt: [...guidance, ...stillGuidance(sources, labelFor), text].filter(Boolean).join('\n') }
}
