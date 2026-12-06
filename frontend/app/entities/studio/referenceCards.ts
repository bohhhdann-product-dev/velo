import type { CanvasNode, Project, ReferenceNode } from './types'
import { referenceHandle, replaceMentions } from './mentions'

/** URLs expire and names are editable; neither identifies a library asset. */
export function sameReference(left: ReferenceNode, right: ReferenceNode): boolean {
  return Boolean(left.assetId && left.assetId === right.assetId
    && (left.assetKind ?? 'image') === (right.assetKind ?? 'image')
    && left.characterVersionId === right.characterVersionId)
}

export function existingReference(nodes: CanvasNode[], candidate: ReferenceNode): ReferenceNode | undefined {
  return nodes.find((node): node is ReferenceNode => node.type === 'reference' && sameReference(node, candidate))
}

/** Old boards may contain accidental copies. Preserve intentionally named or
 * grouped cards, and keep the first wire's position in each generator's inputs. */
export function mergeDuplicateReferences(project: Project): Project {
  const kept: CanvasNode[] = []
  const ids = new Map<string, string>()
  const handles = new Map<string, string>()
  for (const node of project.nodes) {
    const duplicate = node.type === 'reference' && kept.find((item): item is ReferenceNode =>
      item.type === 'reference' && sameReference(item, node)
      && item.title === node.title && item.groupId === node.groupId)
    if (duplicate) {
      ids.set(node.id, duplicate.id)
      handles.set(referenceHandle(node as ReferenceNode), referenceHandle(duplicate))
    } else kept.push(node)
  }
  if (!ids.size) return project
  const edges = new Set<string>()
  return { ...project,
    nodes: kept.map(node => node.type === 'generator' ? { ...node, draft: { ...node.draft,
      prompt: replaceMentions(node.draft.prompt, handles) } } : node),
    edges: project.edges.flatMap(edge => {
      const remapped = { ...edge, from: ids.get(edge.from) ?? edge.from, to: ids.get(edge.to) ?? edge.to }
      const key = JSON.stringify([remapped.from, remapped.to, remapped.slot, remapped.takeId])
      if (edges.has(key)) return []
      edges.add(key)
      return [remapped]
    }),
  }
}
