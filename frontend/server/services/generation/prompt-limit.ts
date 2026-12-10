/** Vela's document limit also bounds the final provider prompt, including
 * generated reference/voice guidance. This is not an invented provider limit. */
export const GENERATION_PROMPT_MAX_CHARS = 12_000
export const generationPromptTooLong = (prompt: string) => prompt.length > GENERATION_PROMPT_MAX_CHARS
export const GENERATION_PROMPT_TOO_LONG = 'The prompt and reference guidance exceed 12,000 characters. Shorten the prompt before generating.'
