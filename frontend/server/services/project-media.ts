import type postgres from 'postgres'
import { getDb } from '../utils/db'
import { ASSET_ID, assetUrl, fail, lockOwner, ownedAsset, type Db } from './media'

type ReferenceLike = { type: string; assetId?: string; assetKind?: string; characterVersionId?: string; takeId?: string; generationId?: string; takes?: { takeId: string; generationId: string }[] }

async function checkReference(db: Db, ownerId: string, node: ReferenceLike, allowDeleted = false) {
  if (node.type === 'take' && node.takes) {
    for (const take of node.takes) await checkReference(db, ownerId, { type: 'take', ...take }, allowDeleted)
    return
  }
  if (node.type === 'take') {
    if (!ASSET_ID.test(node.takeId ?? '') || !ASSET_ID.test(node.generationId ?? '')) fail(404, 'not_found', 'Generation result not found')
    const [take] = await db`SELECT t.id, t.status, t.output_asset_id, g.deleted_at FROM generation_takes t JOIN generations g ON g.id = t.generation_id
      WHERE t.id = ${node.takeId!} AND g.id = ${node.generationId!} AND g.owner_id = ${ownerId}`
    if (!take || (!allowDeleted && take.deleted_at)) fail(404, 'not_found', 'Generation result not found')
    if (!allowDeleted && take.status === 'done') {
      if (!take.output_asset_id) fail(404, 'not_found', 'Generation result not found')
      await ownedAsset(db, ownerId, take.output_asset_id)
    }
    return
  }
  if (node.type !== 'reference') return
  if (!node.assetId) fail(400, 'invalid_reference', 'A reference requires a stored image')
  if (allowDeleted) {
    if (!ASSET_ID.test(node.assetId)) fail(404, 'not_found', 'Image not found')
    const [asset] = await db`SELECT id FROM assets WHERE id = ${node.assetId} AND owner_id = ${ownerId}`
    if (!asset) fail(404, 'not_found', 'Image not found')
  } else {
    const asset = await ownedAsset(db, ownerId, node.assetId)
    if (node.assetKind === 'video' ? asset.mime_type !== 'video/mp4' : !['image/png', 'image/jpeg', 'image/webp'].includes(asset.mime_type)) fail(400, 'invalid_reference', 'The reference kind does not match its file.')
  }
  if (node.assetKind === 'character') {
    if (!node.characterVersionId || !ASSET_ID.test(node.characterVersionId))
      fail(400, 'invalid_reference', 'A character reference requires a published version')
    const [version] = await db`SELECT sheet_asset_id, retired_at FROM character_versions
      WHERE id = ${node.characterVersionId} AND owner_id = ${ownerId}`
    if (!version || version.sheet_asset_id !== node.assetId || (!allowDeleted && version.retired_at)) fail(404, 'not_found', 'Character version not found')
  } else if (!['image', 'video'].includes(node.assetKind ?? '') || node.characterVersionId) {
    fail(400, 'invalid_reference', 'Invalid image reference')
  }
}

export async function validateProjectReferences<T extends ReferenceLike>(tx: postgres.TransactionSql, ownerId: string, nodes: T[]) {
  await lockOwner(tx, ownerId)
  for (const node of nodes) await checkReference(tx, ownerId, node)
}

export async function hydrateProjectReferences<T extends ReferenceLike>(ownerId: string, nodes: T[]): Promise<T[]> {
  const db = getDb()
  const result: T[] = []
  for (const node of nodes) {
    // A receipt can describe an older board whose image has since been deleted.
    // Preserve its accepted result; the file endpoint still denies deleted media.
    await checkReference(db, ownerId, node, true)
    if (node.type === 'reference') {
      const [asset] = await db`SELECT mime_type, preview_key, duration_ms FROM assets WHERE id = ${node.assetId!} AND owner_id = ${ownerId}`
      const video = asset?.mime_type === 'video/mp4'
      result.push({ ...node, url: assetUrl(node.assetId!, video ? 'source' : 'preview'),
        ...(video ? { posterUrl: asset?.preview_key ? assetUrl(node.assetId!) : undefined, durationS: asset?.duration_ms ? asset.duration_ms / 1000 : undefined } : {}) })
    } else result.push({ ...node })
  }
  return result
}
