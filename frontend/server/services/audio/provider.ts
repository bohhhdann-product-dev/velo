import { generationConfig } from '../generation/config'
import { ProviderFailure } from '../generation/provider'
import { providerOutputUrl } from '../provider-download'
export const SEED_AUDIO_MODEL = 'dola-seed-audio-1-5-261128'
export const AUDIO_PRICING_VERSION = 'seed-audio-2026-12-06-v1'
export const MAX_AUDIO_SCRIPT = 10_000
export function audioConfig() {
  const ark = generationConfig()
  const model = process.env.ARK_AUDIO_MODEL?.trim() || SEED_AUDIO_MODEL
  const modelValid = model === SEED_AUDIO_MODEL || /^ep-[a-zA-Z0-9-]{1,100}$/.test(model)
  const configured = ark.modelArkConfigured && modelValid
  return { ...ark, model, configured, enabled: configured && process.env.VELA_AUDIO_ENABLED === 'true' && process.env.VELA_GENERATION_ENABLED === 'true' }
}
export function quoteAudio(durationMs: number, discountPercent = 0) {
  if (!Number.isInteger(durationMs) || durationMs < 4000 || durationMs > 360_000
    || !Number.isInteger(discountPercent) || discountPercent < 0 || discountPercent > 100) throw new Error('invalid_audio_quote')
  // $0.90/min × 1.75 markup / $0.001 per token, fixed before submission.
  const baseTokens = Math.ceil(durationMs * 0.9 * 1.75 / 60)
  return { totalTokens: Math.max(1, Math.ceil(baseTokens * (100 - discountPercent) / 100)), baseTokens,
    discountPercent, version: AUDIO_PRICING_VERSION, durationMs, providerUsdPerMinute: 0.9 }
}
export function audioScriptPrefill(prompt: string) {
  // Preserve the user's exact dialogue and instructions; no extra LLM or invented speakers.
  const instruction = 'Create a complete soundtrack timed to this reference video. Keep the spoken lines and audio directions below unchanged. Do not change the picture.'
  const budget = MAX_AUDIO_SCRIPT - instruction.length - 32
  return `${instruction}\n\n${[...prompt].slice(0, budget).join('')}`.trim()
}
export function validateAudioScript(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > MAX_AUDIO_SCRIPT)
    throw new ProviderFailure('rejected', 'invalid_audio_script')
  return value.trim()
}
export function bindAudioVoices(script: string, names: string[]) {
  const binding = names.length ? `Voice references: ${names.map((name, i) => `${name} (@Audio ${i + 1})`).join(', ')}.\n\n` : ''
  return validateAudioScript(binding + script)
}
export function soundtrackRequest(model: string, script: string, videoUrl: string, voiceUrls: string[] = []) {
  const video = new URL(videoUrl)
  if (video.protocol !== 'https:' || video.username || video.password || voiceUrls.length > 6) throw new ProviderFailure('rejected', 'invalid_audio_reference')
  if (voiceUrls.some(url => !/^data:audio\/wav;base64,[A-Za-z0-9+/]+=*$/.test(url))) throw new ProviderFailure('rejected', 'invalid_audio_reference')
  return { model, content: [ { type: 'text', text: validateAudioScript(script) },
    { type: 'video_url', video_url: { url: videoUrl }, role: 'reference_video' },
    ...voiceUrls.map(url => ({ type: 'audio_url', audio_url: { url }, role: 'reference_audio' })) ],
    output_format: 'wav', audio_config: { sample_rate: 44100 } }
}
export interface SoundtrackOutput { url: string; durationMs: number }
export interface SoundtrackProvider { create(input: { model: string; script: string; videoUrl: string; voiceUrls: string[] }): Promise<SoundtrackOutput> }
export function seedAudioProvider(fetcher: typeof fetch = fetch): SoundtrackProvider {
  return { async create(input) {
    const config = audioConfig()
    if (!config.enabled || input.model !== config.model) throw new ProviderFailure('rejected', 'audio_disabled')
    let response: Response
    try { response = await fetcher(config.baseUrl + '/contents/generations', { method: 'POST',
      headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(soundtrackRequest(input.model, input.script, input.videoUrl, input.voiceUrls)),
      signal: AbortSignal.timeout(180_000), redirect: 'error' }) }
    catch { throw new ProviderFailure('unknown', 'audio_submission_unknown') }
    let data: any
    try { data = await response.json() } catch { throw new ProviderFailure('unknown', 'audio_invalid_response') }
    if (!response.ok || data.error) {
      const definitive = (response.status >= 400 && response.status < 500 && response.status !== 408) || (response.ok && data.error)
      const code = typeof data.error?.code === 'string' && /^[\w.-]{1,100}$/.test(data.error.code) ? data.error.code : 'audio_provider_error'
      throw new ProviderFailure(definitive ? 'rejected' : 'unknown', code)
    }
    const url = data.content?.audios?.[0]?.url, durationMs = data.usage?.duration_ms
    if (typeof url !== 'string' || !Number.isInteger(durationMs) || durationMs < 1 || durationMs > 360000)
      throw new ProviderFailure('unknown', 'audio_invalid_response')
    try { providerOutputUrl(url) } catch { throw new ProviderFailure('unknown', 'audio_invalid_output_origin') }
    return { url, durationMs }
  } }
}
