import { createError } from 'h3'
import { videoInputPlan } from '../../../app/entities/studio/videoInputs'
import type { GenerationReference } from './provider'

/** Number mentions after ordering/deduplication so every handle names the image
 * actually sent. Frame guidance in omni mode is approximate, never an exact role.
 */
export function modelArkInputs(prompt: string, sources: Array<GenerationReference & { handle?: string }>, video: boolean) {
  const plan = videoInputPlan(sources.map(source => ({ ...source, key: source.assetId,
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
  const indices = new Map(sources.filter(source => source.handle).map(source => [source.handle!,
    ordered.findIndex(item => video ? item.assetId === source.assetId : item.nodeId === source.nodeId) + 1]))
  const text = prompt.replace(/(^|[^\p{L}\p{N}_@-])@([\p{L}\p{N}_-]+)/gu,
    (match, boundary: string, handle: string) => indices.has(handle) ? `${boundary}image ${indices.get(handle)}` : match).trim()
  const guidance = video && plan.approximate ? [
    plan.startIndex ? `Image ${plan.startIndex} is the first frame.` : '',
    plan.endIndex ? `Image ${plan.endIndex} is the last frame.` : '',
  ].filter(Boolean) : []
  const references: GenerationReference[] = ordered.map(source => {
    const characterVersionId = source.characterVersionId ?? characterVersions.get(source.assetId)
    return { nodeId: source.nodeId, assetId: source.assetId,
      ...(characterVersionId ? { characterVersionId } : {}),
      role: video && plan.approximate ? 'reference_image' : source.role }
  })
  return { references, prompt: [...guidance, text].filter(Boolean).join('\n') }
}
