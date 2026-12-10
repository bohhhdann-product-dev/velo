import { useLocale } from '~/shared/i18n/useLocale'
import { getCurrentScope, onScopeDispose, readonly, shallowRef } from 'vue'
import { isNavigationFailure } from 'vue-router'
import { toast } from 'vue-sonner'
import type { Character } from '~/entities/character/types'
import type { MentionAsset } from '~/entities/studio/prompt'
import type { Mode } from '~/entities/studio/types'
import { useStudioStore } from '~/stores/studio'
import { characterVideoBlocked, preferredVideoModel } from '~/entities/studio/generation'

export function characterAsset(character: Character): MentionAsset {
  return {
    id: character.sheetAssetId ?? `character:${character.id}`,
    ...(character.characterVersionId
      ? { characterVersionId: character.characterVersionId }
      : {}),
    kind: 'character',
    name: character.name,
    handle: character.handle,
    url: character.sheetUrl!,
  }
}
export function useCharacterPlacement() {
  const { t } = useLocale()
  const studio = useStudioStore()
  const placing = shallowRef(false)
  let active = true
  if (getCurrentScope()) onScopeDispose(() => { active = false })
  // A failed/aborted navigation can leave a successfully created node behind.
  // Retrying the same action reopens that node's canvas instead of duplicating it.
  let placement: { key: string; projectId: string; nodeId: string } | undefined
  async function place(character: Character, mode: Mode, editPrompt?: string) {
    if (placing.value || !active || !character.savedAt || !character.sheetUrl) return
    placing.value = true
    try {
      let modelId: string | undefined
      if (mode === 'video' && studio.live) {
        const reason = characterVideoBlocked(studio.generationCapabilities)
        if (reason) { toast.error(t(reason)); return }
        modelId = preferredVideoModel(studio.generationCapabilities, true)
      }
      const key = JSON.stringify([character.id, character.characterVersionId, character.sheetAssetId, character.revision, mode, modelId, editPrompt])
      const existing = placement?.key === key && studio.project(placement.projectId)?.nodes.some(node => node.id === placement!.nodeId)
      if (!existing) {
        studio.seed()
        const project = studio.projects[0] ?? (await studio.createProjectAsync())
        if (!active) return
        const position = studio.freePosition(project.id, 480, 160, 336, mode === 'video' ? 589 : 429)
        const generator = studio.addGeneratorNode(project.id, position.x, position.y, mode)
        if (modelId) studio.updateDraft(project.id, generator.id, { modelId })
        const result = studio.mentionAsset(project.id, generator.id, characterAsset(character), editPrompt ?? '', {
          start: 0,
          end: 0,
        })
        if (!result.ok) {
          studio.removeNode(project.id, generator.id)
          toast.error(t(result.error))
          return
        }
        if (editPrompt) studio.updateDraft(project.id, generator.id, { aspect: '16:9', count: 1, ...(character.sheetModel ? { modelId: character.sheetModel } : {}) })
        placement = { key, projectId: project.id, nodeId: generator.id }
      }
      const navigation = await navigateTo(`/p/${placement!.projectId}`)
      if (active && (navigation === false || isNavigationFailure(navigation)))
        toast.error(t('Could not open canvas.'))
    } catch (cause) {
      if (active) toast.error(t(cause instanceof Error ? cause.message : 'Could not open canvas.'))
    } finally { placing.value = false }
  }
  return { placing: readonly(placing), useInVideo: (character: Character) => place(character, 'video'), useInImage: (character: Character) => place(character, 'image'),
    editSheet: (character: Character, instructions: string) => place(character, 'image', `Edit this character reference sheet. Keep the same person, face and body proportions. Preserve its multiple reference views and framing. Requested change: ${instructions.trim()}`),
  }
}
