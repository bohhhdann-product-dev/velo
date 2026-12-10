import type { CharacterOutput } from '../../app/entities/character/types'
import { getDb } from '../utils/db'
import { assetUrl, fail } from './media'

/** Read immutable generation pins, including earlier published character versions. */
export async function listCharacterOutputs(ownerId: string, characterId: string): Promise<CharacterOutput[]> {
  const db = getDb()
  const [character] = await db`SELECT id, document FROM characters WHERE id = ${characterId} AND owner_id = ${ownerId} AND deleted_at IS NULL`
  if (!character) fail(404, 'not_found', 'Character not found')
  const rows = await db`SELECT t.id, g.id AS generation_id, g.project_id, p.title AS project_title,
      g.draft, g.manifest, g.created_at, a.id AS asset_id, a.preview_key, a.view_key
    FROM generation_takes t JOIN generations g ON g.id = t.generation_id
      JOIN projects p ON p.id = g.project_id AND p.owner_id = g.owner_id
      JOIN assets a ON a.id = t.output_asset_id AND a.owner_id = g.owner_id
    WHERE g.owner_id = ${ownerId} AND g.deleted_at IS NULL AND p.deleted_at IS NULL
      AND t.status = 'done' AND a.deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM character_versions v
        WHERE v.character_id = ${characterId} AND v.owner_id = ${ownerId}
          AND EXISTS (SELECT 1 FROM jsonb_array_elements(g.manifest->'references') ref
            WHERE ref->>'characterVersionId' = v.id::text))
    ORDER BY g.created_at DESC, t.created_at DESC, t.id DESC LIMIT 60`
  return rows.map(row => ({
    id: row.id as string, generationId: row.generation_id as string,
    projectId: row.project_id as string, projectTitle: row.project_title as string,
    mode: row.draft.mode, aspect: row.draft.aspect, modelId: row.draft.modelId,
    canApplyAsSheet: row.draft.mode === 'image' && Boolean(character.document.savedAt)
      && row.manifest.references.some((reference: { characterVersionId?: string }) => reference.characterVersionId === character.document.characterVersionId)
      && character.document.sheetAssetId !== row.asset_id,
    previewUrl: row.preview_key ? assetUrl(row.asset_id) : row.draft.mode === 'image' ? assetUrl(row.asset_id, 'source') : null,
    sourceUrl: row.draft.mode === 'image' ? assetUrl(row.asset_id, 'source') : null,
    viewUrl: row.draft.mode === 'image' && row.view_key ? assetUrl(row.asset_id, 'view') : null,
    createdAt: new Date(row.created_at).getTime(),
  }))
}
