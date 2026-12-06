export const CAMERA_MOVES = [
  { id: 'push', en: 'Push in', uk: 'Наближення', prompt: 'the camera dollies slowly toward the subject' },
  { id: 'pull', en: 'Pull back', uk: 'Віддалення', prompt: 'the camera dollies slowly away from the subject' },
  { id: 'orbit', en: 'Orbit', uk: 'Обліт', prompt: 'the camera arcs smoothly around the subject at a constant height' },
  { id: 'track', en: 'Track', uk: 'Супровід', prompt: 'the camera tracks alongside the subject' },
  { id: 'rise', en: 'Rise', uk: 'Підйом', prompt: 'the camera rises smoothly to reveal the surroundings' },
] as const
export const FILM_LIGHTING = [
  { id: 'window', en: 'Window light', uk: 'Світло з вікна', prompt: 'soft daylight from a side window, gentle shadows' },
  { id: 'golden', en: 'Golden hour', uk: 'Золота година', prompt: 'warm low sunlight, soft directional shadows' },
  { id: 'studio', en: 'Studio softbox', uk: 'Студійне світло', prompt: 'a large diffused studio key light with subtle fill' },
  { id: 'neon', en: 'Neon', uk: 'Неон', prompt: 'practical neon lights with controlled contrast' },
] as const
export const FILM_COLORS = [
  { id: 'natural', en: 'Natural', uk: 'Природна', color: '#a6af94', prompt: 'natural color, accurate skin tones and gentle contrast' },
  { id: 'warm', en: 'Warm film', uk: 'Тепла плівка', color: '#c19771', prompt: 'warm film color, restrained saturation and soft highlights' },
  { id: 'cool', en: 'Cool night', uk: 'Прохолодна ніч', color: '#718e9f', prompt: 'cool blue shadows with neutral skin tones' },
  { id: 'mono', en: 'Monochrome', uk: 'Монохром', color: '#92928f', prompt: 'black and white with rich tonal separation' },
] as const
export interface FilmSetup { moves: string[]; lighting: string; color: string; lens: string }
export function filmSetupText(setup: FilmSetup, durationS: number): string {
  const lines: string[] = []
  const lens = ({ wide: 'a 24mm lens, a wide environmental view', natural: 'a 35mm lens, a natural perspective', portrait: 'an 85mm lens, a compressed portrait perspective' } as Record<string, string>)[setup.lens]
  if (lens) lines.push(`Camera: ${lens}.`)
  const moves = [...new Set(setup.moves)].slice(0, 3).map(id => CAMERA_MOVES.find(item => item.id === id)).filter(item => !!item)
  if (moves.length) {
    const duration = Number.isFinite(durationS) && durationS > 0 ? durationS : 5
    const stamp = (n: number) => Number(n.toFixed(1))
    lines.push('Camera movement, one continuous shot with no cuts: ' + moves.map((move, index) =>
      `${stamp(duration * index / moves.length)}–${stamp(duration * (index + 1) / moves.length)}s, ${move.prompt}`).join('; ') + '.')
  }
  const color = FILM_COLORS.find(item => item.id === setup.color)
  const lighting = FILM_LIGHTING.find(item => item.id === setup.lighting)
  if (color) lines.push(`Color grade: ${color.prompt}.`)
  if (lighting) lines.push(`Lighting: ${lighting.prompt}.`)
  return lines.join('\n')
}
export function applyFilmSetup(prompt: string, next: string, previous = ''): string {
  let brief = prompt
  if (previous && brief.includes(previous)) brief = brief.replace(previous, '').trimEnd()
  if (!next || brief.includes(next)) return brief
  return `${brief.trimEnd()}${brief.trim() ? '\n\n' : ''}${next}`
}
