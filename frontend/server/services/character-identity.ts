import type { CharacterKind, CharacterProvenance } from '../../app/entities/character/types'
import { assertAccountActive } from './account-policy'
import { assertRealCharacterVerification } from './identity-verification'
import { fail, type Db, type AssetRow } from './media'

export function characterIdentity(document: { kind?: unknown; provenance?: unknown }) {
  const kind: CharacterKind = document.kind === 'ai' && document.provenance === 'declared_ai' ? 'ai' : 'real'
  const provenance: CharacterProvenance = kind === 'ai' ? 'declared_ai' : 'real_person'
  return { kind, provenance }
}
export async function assertCharacterIdentity(db: Db, ownerId: string, document: { kind?: unknown; provenance?: unknown }) {
  await assertAccountActive(db, ownerId)
  if (characterIdentity(document).kind === 'real') await assertRealCharacterVerification(db, ownerId)
}
/** Include legacy rows, deleted drafts and retired versions: deletion is not a provenance reset. */
export async function isKnownRealAsset(db: Db, ownerId: string, assetId: string) {
  const [known] = await db`SELECT EXISTS (
    SELECT 1 FROM assets a WHERE a.id = ${assetId} AND a.owner_id = ${ownerId} AND a.character_provenance = 'real_person'
  ) OR EXISTS (
    SELECT 1 FROM characters c WHERE c.owner_id = ${ownerId}
      AND NOT (COALESCE(c.document->>'kind', 'real') = 'ai' AND COALESCE(c.document->>'provenance', '') = 'declared_ai') AND (
      c.document->>'sheetAssetId' = ${assetId}
      OR EXISTS (SELECT 1 FROM jsonb_each(COALESCE(c.document->'face'->'photos', '{}'::jsonb)) p WHERE p.value->>'assetId' = ${assetId})
      OR EXISTS (SELECT 1 FROM jsonb_each(COALESCE(c.document->'body'->'photos', '{}'::jsonb)) p WHERE p.value->>'assetId' = ${assetId})
    )
  ) OR EXISTS (
    SELECT 1 FROM character_versions v WHERE v.owner_id = ${ownerId}
      AND NOT (COALESCE(v.document->>'kind', 'real') = 'ai' AND COALESCE(v.document->>'provenance', '') = 'declared_ai') AND (
      v.sheet_asset_id::text = ${assetId}
      OR EXISTS (SELECT 1 FROM jsonb_each(COALESCE(v.document->'face'->'photos', '{}'::jsonb)) p WHERE p.value->>'assetId' = ${assetId})
      OR EXISTS (SELECT 1 FROM jsonb_each(COALESCE(v.document->'body'->'photos', '{}'::jsonb)) p WHERE p.value->>'assetId' = ${assetId})
    )
  ) AS known`
  return known?.known === true
}
export async function bindCharacterAsset(db: Db, ownerId: string, asset: Pick<AssetRow, 'id'>, kind: CharacterKind) {
  if (kind === 'ai' && await isKnownRealAsset(db, ownerId, asset.id))
    fail(400, 'real_reference_not_allowed', 'This photo belongs to a real-person character. Use the real-person flow instead.')
  await db`UPDATE assets SET character_provenance = ${kind === 'real' ? 'real_person' : 'declared_ai'}
    WHERE id = ${asset.id} AND owner_id = ${ownerId} AND (character_provenance IS NULL OR character_provenance <> 'real_person')`
}
export async function assertReferenceIdentity(db: Db, ownerId: string, reference: { assetId: string; characterVersionId?: string }) {
  if (reference.characterVersionId) {
    const [version] = await db`SELECT document FROM character_versions
      WHERE id = ${reference.characterVersionId} AND owner_id = ${ownerId} AND retired_at IS NULL`
    if (!version) fail(404, 'not_found', 'Character version not found.')
    await assertCharacterIdentity(db, ownerId, version.document)
  }
  if (await isKnownRealAsset(db, ownerId, reference.assetId)) await assertRealCharacterVerification(db, ownerId)
}

export async function assertGenerationIdentity(db: Db, ownerId: string, manifest: {
  references: { assetId: string; characterVersionId?: string }[]
  voiceReferences?: { characterId: string }[]
}, sourceAssetId?: string) {
  for (const reference of manifest.references) await assertReferenceIdentity(db, ownerId, reference)
  if (sourceAssetId) await assertReferenceIdentity(db, ownerId, { assetId: sourceAssetId })
  for (const voice of manifest.voiceReferences ?? []) {
    const [character] = await db`SELECT document FROM characters WHERE id = ${voice.characterId} AND owner_id = ${ownerId} AND deleted_at IS NULL`
    if (!character) fail(404, 'not_found', 'Character voice is no longer available.')
    await assertCharacterIdentity(db, ownerId, character.document)
  }
}

/** Classification only: paid outputs still ingest if approval became unavailable. */
export async function inheritRealCharacterProvenance(db: Db, ownerId: string, outputId: string, sources: string[]) {
  for (const assetId of new Set(sources)) {
    if (await isKnownRealAsset(db, ownerId, assetId)) {
      await db`UPDATE assets SET character_provenance = 'real_person' WHERE id = ${outputId} AND owner_id = ${ownerId}`
      return
    }
  }
}
