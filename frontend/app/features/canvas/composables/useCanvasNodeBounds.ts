import { nextTick, onBeforeUnmount, onMounted, shallowReactive } from 'vue'

/** Keep selection groups and the minimap aligned with rendered card sizes. */
export function useCanvasNodeBounds(cameraScale: () => number) {
  const sizes = shallowReactive(new Map<string, { w: number; h: number }>())
  const cards = new Map<string, HTMLElement>()
  const ids = new Map<Element, string>()
  let observer: ResizeObserver | undefined
  let active = true
  let mounted = false

  function measure(id: string, card: HTMLElement) {
    const rect = card.getBoundingClientRect()
    const scale = cameraScale()
    if (scale <= 0 || !Number.isFinite(scale)) return
    const w = rect.width / scale, h = rect.height / scale
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return
    const previous = sizes.get(id)
    if (!previous || Math.abs(previous.w - w) > 0.01 || Math.abs(previous.h - h) > 0.01)
      sizes.set(id, { w, h })
  }

  function register(id: string, wrapper: HTMLElement | null) {
    const card = wrapper?.querySelector<HTMLElement>('[data-node]') ?? null
    const previous = cards.get(id)
    if (previous === card) return
    if (previous) {
      observer?.unobserve(previous)
      ids.delete(previous)
      cards.delete(id)
    }
    if (!card) { sizes.delete(id); return }
    cards.set(id, card)
    ids.set(card, id)
    if (mounted) {
      measure(id, card)
      observer?.observe(card)
    }
  }

  onMounted(async () => {
    // The viewport applies its camera transform after its template refs resolve.
    // Read layout after that flush.
    await nextTick()
    if (!active) return
    mounted = true
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(entries => {
        if (!mounted) return
        for (const entry of entries) {
          const id = ids.get(entry.target)
          if (id) measure(id, cards.get(id)!)
        }
      })
    }
    for (const [id, card] of cards) {
      measure(id, card)
      observer?.observe(card)
    }
  })
  onBeforeUnmount(() => {
    active = false
    mounted = false
    observer?.disconnect()
    cards.clear()
    ids.clear()
    sizes.clear()
  })
  return { register, sizeOf: (id: string) => sizes.get(id) }
}
