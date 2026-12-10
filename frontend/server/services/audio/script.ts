import { AUDIO_SCRIPT_LIMIT } from '../../../app/entities/studio/audio'
import { ProviderFailure } from '../generation/provider'

export const PROVIDER_AUDIO_SCRIPT_LIMIT = 10_000
export const NO_DIALOGUE_INSTRUCTION = 'There is no speech in this video: no one says any words. Generate no dialogue and no voice-over.'

/** A quote containing words, rather than an apostrophe inside a word. */
function hasQuotedLine(script: string) {
  const closing: Record<string, string> = { '"': '"', '“': '”', '„': '“', '‘': '’', '«': '»', '{': '}', "'": "'" }
  const letter = (value: string | undefined) => !!value && /[\p{L}\p{N}]/u.test(value)
  for (let start = 0; start < script.length; start++) {
    const open = script[start]!, close = closing[open]
    if (!close || (open === "'" && letter(script[start - 1]))) continue
    for (let end = start + 1; end < script.length && script[end] !== '\n'; end++) {
      if (script[end] !== close) continue
      // “It's” or 'I can't.' keep the apostrophe inside their line.
      if ((close === "'" || close === '’') && letter(script[end - 1]) && letter(script[end + 1])) continue
      if (script.slice(start + 1, end).trim()) return true
      break
    }
  }
  return false
}
const SPOKEN_AFTER_COLON = /(?:^|[^\p{L}])(?:says?|said|asks?|answers?|replies|whispers?|speaks?|shouts?|tells?|говорить|каже|сказав|сказала|запитує|відповідає|шепоче|промовляє)[^:.!?\n]{0,60}:\s*\S/iu

export function hasSpokenWords(script: string) {
  return hasQuotedLine(script) || SPOKEN_AFTER_COLON.test(script)
}
export function validateAudioScript(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > AUDIO_SCRIPT_LIMIT)
    throw new ProviderFailure('rejected', 'invalid_audio_script')
  return value.trim()
}
export function validateProviderAudioScript(value: string) {
  if (!value.trim() || [...value].length > PROVIDER_AUDIO_SCRIPT_LIMIT)
    throw new ProviderFailure('rejected', 'invalid_audio_script')
  return value
}
export function bindAudioVoices(script: string, names: string[]) {
  const binding = names.length ? `Voice references: ${names.map((name, i) => `${name} (@Audio ${i + 1})`).join(', ')}.` : ''
  // Do not infer or invent dialogue from a face moving. Spoken words remain exactly as the user wrote them.
  return validateProviderAudioScript([binding, script, hasSpokenWords(script) ? '' : NO_DIALOGUE_INSTRUCTION].filter(Boolean).join('\n\n'))
}
