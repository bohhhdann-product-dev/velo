import { quoteGeneration } from '../../../app/entities/studio/pricing'
import type { Draft } from '../../../app/entities/studio/types'
import { fail } from '../media'
import type { GenerationManifest } from './provider'

/** BytePlus publishes a separate minimum-token table for video inputs. Do not
 * silently price them as still images or invent a floor when that table is absent.
 * Keys: modelId:quality:aspect:outputSeconds; values: verified minimum tokens.
 */
function minimumTokens(draft: Draft): number | null {
  let table: Record<string, unknown>
  try { table = JSON.parse(process.env.ARK_VIDEO_INPUT_MINIMUM_TOKENS ?? '{}') }
  catch { return null }
  const value = table?.[`${draft.modelId}:${draft.videoQuality}:${draft.aspect}:${draft.durationS}`]
  return Number.isSafeInteger(value) && (value as number) > 0 ? value as number : null
}
export function videoReferenceReadiness() {
  if (process.env.VELA_STORAGE_DRIVER !== 's3' || !process.env.AWS_S3_BUCKET || !process.env.AWS_REGION)
    return 'Video references need private cloud storage so the model can read the video.'
  try {
    const entries = Object.values(JSON.parse(process.env.ARK_VIDEO_INPUT_MINIMUM_TOKENS ?? '{}'))
    if (!entries.some(value => Number.isSafeInteger(value) && (value as number) > 0)) return 'Video reference pricing is being verified.'
  } catch { return 'Video reference pricing is being verified.' }
  return null
}
export function quoteManifest(manifest: GenerationManifest, discountPercent: number, quote = quoteGeneration) {
  const videos = manifest.references.filter(ref => ref.role === 'reference_video')
  if (!videos.length) return quote(manifest.draft, manifest.references.length, discountPercent)
  const durationS = videos.reduce((total, ref) => total + (ref.durationS ?? 0), 0)
  const minimum = minimumTokens(manifest.draft)
  if (minimum === null) fail(503, 'video_pricing_unavailable', 'Video reference pricing is not verified for these settings yet.')
  return quote(manifest.draft, manifest.references.length, discountPercent, { durationS, minimumTokens: minimum })
}
