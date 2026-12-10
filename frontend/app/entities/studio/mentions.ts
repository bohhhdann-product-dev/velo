import type { ReferenceNode } from './types'

export function handleFromName(name: string) {
  return (
    name
      .normalize('NFKC')
      .trim()
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'reference'
  )
}
export function referenceHandle(node: Pick<ReferenceNode, 'handle' | 'name' | 'title'>) {
  return node.handle || handleFromName(node.title ?? node.name)
}
export function uniqueHandle(name: string, taken: Iterable<string>) {
  const used = new Set([...taken].map(normalizeHandle)),
    base = handleFromName(name)
  let handle = base,
    suffix = 2
  while (used.has(normalizeHandle(handle))) {
    const ending = `-${suffix++}`
    handle = `${base.slice(0, 48 - ending.length)}${ending}`
  }
  return handle
}
export function replaceMentions(prompt: string, handles: Map<string, string>) {
  const normalized = new Map([...handles].map(([name, replacement]) => [normalizeHandle(name), replacement]))
  return prompt.replace(
    /(^|[^\p{L}\p{M}\p{N}_@-])@([\p{L}\p{M}\p{N}_-]+)/gu,
    (match, boundary: string, handle: string) =>
      normalized.has(normalizeHandle(handle)) ? `${boundary}@${normalized.get(normalizeHandle(handle))}` : match,
  )
}
export function mentionAt(text: string, start: number, end = start) {
  if (start !== end) return null
  const match = /(?:^|[^\p{L}\p{M}\p{N}_@-])@([\p{L}\p{M}\p{N}_-]*)$/u.exec(text.slice(0, start))
  return match ? { start: start - match[1]!.length - 1, end: start, query: match[1]! } : null
}
export function insertMention(text: string, range: { start: number; end: number }, handle: string) {
  const token = `@${handle} `
  return {
    text:
      text.slice(0, range.start) + token + text.slice(range.end).replace(/^[\p{L}\p{M}\p{N}_-]* ?/u, ''),
    caret: range.start + token.length,
  }
}

export function mentionedHandles(prompt: string) {
  return [
    ...new Set(
      [...prompt.matchAll(/(?:^|[^\p{L}\p{M}\p{N}_@-])@([\p{L}\p{M}\p{N}_-]+)/gu)].map((match) => match[1]!),
    ),
  ]
}

export const normalizeHandle = (handle: string) => handle.normalize('NFKC').toLocaleLowerCase('en-US')

type NamedSource = { id: string; type: string; title?: string; name?: string; handle?: string;
  takeId?: string; generationId?: string; takes?: { takeId: string; generationId: string }[];
  mentionHandles?: { takeId: string; handle: string }[] }
export interface CanvasMention { nodeId: string; takeId?: string; handle: string }
export const mentionKey = (nodeId: string, takeId?: string) => `${nodeId}:${takeId ?? ''}`

/** Shared by the editor and the server. Saved names are reserved first; changing
 * the visible take or adding a new card never moves a name already in use. */
export function canvasMentions(nodes: NamedSource[]): CanvasMention[] {
  const sources = nodes.flatMap<{ nodeId: string; takeId?: string; base: string; saved?: string }>((node, index) => {
    if (node.type === 'reference') return [{ nodeId: node.id, takeId: undefined,
      base: node.title ?? node.name ?? 'reference', saved: referenceHandle({ name: node.name ?? 'reference', title: node.title, handle: node.handle }) }]
    if (node.type !== 'take' || !node.takeId) return []
    return (node.takes ?? [{ takeId: node.takeId }]).map((take, takeIndex) => ({
      nodeId: node.id, takeId: take.takeId,
      base: `${node.title ?? `result-${index + 1}`}${take.takeId === (node.mentionHandles?.[0]?.takeId ?? node.takeId) ? '' : `-take-${takeIndex + 1}`}`,
      saved: node.mentionHandles?.find(item => item.takeId === take.takeId)?.handle,
    }))
  })
  const used: string[] = []
  const assigned = new Map<string, string>()
  for (const source of sources.filter(source => source.saved)) {
    const handle = uniqueHandle(source.saved!, used)
    used.push(handle); assigned.set(mentionKey(source.nodeId, source.takeId), handle)
  }
  return sources.map(source => {
    const key = mentionKey(source.nodeId, source.takeId)
    const handle = assigned.get(key) ?? uniqueHandle(source.base, used)
    if (!assigned.has(key)) used.push(handle)
    return { nodeId: source.nodeId, ...(source.takeId ? { takeId: source.takeId } : {}), handle }
  })
}
