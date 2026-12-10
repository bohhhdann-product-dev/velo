import type { CanvasEdge, TakeNode, TakePointer } from './types'

export function takePointers(node: TakePointer & { takes?: TakePointer[] }): TakePointer[] {
  return node.takes ?? [{ takeId: node.takeId, generationId: node.generationId }]
}

export function takePointer(node: TakePointer & { takes?: TakePointer[] }, id = node.takeId) {
  return takePointers(node).find((take) => take.takeId === id)
}

/** Pin legacy edges before the card starts showing another take. */
export function appendTakes(node: TakeNode, additions: TakePointer[], edges: CanvasEdge[]) {
  for (const edge of edges) if (edge.from === node.id && !edge.takeId) edge.takeId = node.takeId
  const takes = takePointers(node)
  node.takes = [...takes, ...additions.filter((next) => !takes.some((take) => take.takeId === next.takeId))]
  if (additions[0]) Object.assign(node, additions[0])
}
