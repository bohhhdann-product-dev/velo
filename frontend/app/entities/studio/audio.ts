// Room for six 60-character voice labels and the provider's no-dialogue instruction.
export const AUDIO_SCRIPT_LIMIT = 9_300
export const AUDIO_VERSION_LIMIT = 10

export function audioFailureKind(code: string | null): 'speech' | 'moderation' | 'other' {
  if (code === 'SpeechContentNotSpecifiedByPrompt') return 'speech'
  if (/^(?:Input|Output)(?:Audio|Video|Text)?SensitiveContentDetected(?:\.[\w]+)*$/.test(code ?? '')) return 'moderation'
  return 'other'
}
