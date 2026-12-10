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
export const FILM_GENRES = [
  { id: 'documentary', en: 'Documentary', uk: 'Документальний', prompt: 'observational documentary, natural behavior and believable detail' },
  { id: 'drama', en: 'Drama', uk: 'Драма', prompt: 'cinematic drama, grounded emotion and intentional composition' },
  { id: 'comedy', en: 'Comedy', uk: 'Комедія', prompt: 'light comedy, expressive timing and playful action' },
  { id: 'fashion', en: 'Fashion', uk: 'Мода', prompt: 'a fashion editorial, deliberate poses and attention to fabric and silhouette' },
  { id: 'romance', en: 'Romance', uk: 'Романтика', prompt: 'a tender romantic film with intimate, natural gestures' },
  { id: 'adventure', en: 'Adventure', uk: 'Пригоди', prompt: 'an adventure film, a strong sense of place and forward momentum' },
] as const
export const FILM_CAMERAS = [
  { id: 'full-frame', en: 'Full frame', uk: 'Повний кадр', prompt: 'a full-frame camera with natural depth separation' },
  { id: 'cinema', en: 'Cinema camera', uk: 'Кінокамера', prompt: 'a digital cinema camera, controlled highlights and fine tonal detail' },
  { id: 'phone', en: 'Phone camera', uk: 'Камера телефона', prompt: 'a smartphone camera, a candid social-video feel' },
  { id: 'action', en: 'Action camera', uk: 'Екшн-камера', prompt: 'a compact action camera with immersive wide perspective' },
] as const
export interface FilmSetup { moves: string[]; lighting: string; color: string; lens: string; genre?: string; era?: string; pace?: string; camera?: string; aperture?: string }
export function filmSetupText(setup: FilmSetup, durationS: number): string {
  const lines: string[] = []
  const genre = FILM_GENRES.find(item => item.id === setup.genre)?.prompt
  const era = ['1970s', '1980s', '1990s', '2000s', 'present day'].includes(setup.era ?? '') ? `set in the ${setup.era}, with coherent clothing, props and surroundings` : ''
  const pace = ({ calm: 'a calm pace with unhurried movement', steady: 'a measured, natural pace', energetic: 'an energetic pace with brisk, clear action' } as Record<string, string>)[setup.pace ?? '']
  const film = [genre, era, pace].filter(Boolean)
  if (film.length) lines.push(`Film: ${film.join('; ')}.`)
  const camera = FILM_CAMERAS.find(item => item.id === setup.camera)?.prompt
  const aperture = ({ '1.4': 'f/1.4, shallow depth of field and a soft background', '2.8': 'f/2.8, clear subject separation with readable surroundings', '5.6': 'f/5.6, deeper focus across the scene' } as Record<string, string>)[setup.aperture ?? '']
  const lens = ({ wide: 'a 24mm lens, a wide environmental view', natural: 'a 35mm lens, a natural perspective', portrait: 'an 85mm lens, a compressed portrait perspective' } as Record<string, string>)[setup.lens]
  const cameraLines = [camera, lens, aperture].filter(Boolean)
  if (cameraLines.length) lines.push(`Camera: ${cameraLines.join('; ')}.`)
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
