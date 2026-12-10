import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { getDb } from '../utils/db'
import { assetDto, ASSET_ID, fail, lockOwner, type AssetRow, type Db } from './media'
import { assertAccountActive } from './account-policy'

/** A missing response is never evidence of moderation. Keep this allow-list
 * narrow so transport, quota and authentication failures cannot become reports.
 */
export function takeRefusal(status: string, code: string | null): 'reference' | 'moderation' | 'sound' | null {
  if (status !== 'failed' || !code) return null
  if (/^OutputAudioSensitiveContentDetected(?:\.[\w]+)*$/.test(code)) return 'sound'
  if (/^Input(?:Image|Video|Audio)SensitiveContentDetected(?:\.[\w]+)*$/.test(code) || code === 'face_rejected') return 'reference'
  if (/^(?:Output(?:Image|Video|Audio)|InputText)SensitiveContentDetected(?:\.[\w]+)*$/.test(code) || code === 'moderated') return 'moderation'
  return null
}

async function reportTake(db: Db, ownerId: string, generationId: string, takeId: string) {
  if (!ASSET_ID.test(generationId) || !ASSET_ID.test(takeId)) fail(404, 'not_found', 'Take not found')
  const [take] = await db`SELECT t.status, t.error_code, g.manifest FROM generation_takes t JOIN generations g ON g.id = t.generation_id
    WHERE t.id = ${takeId} AND g.id = ${generationId} AND g.owner_id = ${ownerId} AND g.deleted_at IS NULL`
  if (!take) fail(404, 'not_found', 'Take not found')
  return take
}

export async function referenceReportTargets(ownerId: string, generationId: string, takeId: string) {
  const db = getDb()
  const take = await reportTake(db, ownerId, generationId, takeId)
  const refusal = takeRefusal(take.status, take.error_code)
  // A generated soundtrack refusal says nothing about a reference file.
  if (!refusal || refusal === 'sound') return { eligible: false, targets: [] }
  const ids = [...new Set<string>((take.manifest.references ?? []).map((r: { assetId: string }) => r.assetId))]
  if (!ids.length) return { eligible: false, targets: [] }
  const rows = await db<(AssetRow & { reported: boolean })[]>`SELECT a.*, EXISTS (
      SELECT 1 FROM studio_reference_reports r WHERE r.asset_id = a.id AND r.owner_id = ${ownerId}
        AND r.provider_code = ${take.error_code} AND r.status = 'open') AS reported
    FROM assets a WHERE a.id IN ${db(ids)} AND a.owner_id = ${ownerId} AND a.deleted_at IS NULL ORDER BY a.created_at`
  return { eligible: rows.length > 0, refusal, targets: rows.map(row => ({ assetId: row.id, name: row.name,
    mediaType: assetDto(row).mediaType, url: assetDto(row).url, reported: row.reported })) }
}

export async function reportReference(ownerId: string, generationId: string, takeId: string, input: unknown) {
  const body = z.object({ assetId: z.string().uuid(), note: z.string().trim().max(1000).default('') }).strict().safeParse(input)
  if (!body.success) fail(400, 'invalid_report', 'Choose a reference and a note up to 1,000 characters.')
  return getDb().begin(async tx => {
    await lockOwner(tx, ownerId)
    await assertAccountActive(tx, ownerId)
    const take = await reportTake(tx, ownerId, generationId, takeId)
    const refusal = takeRefusal(take.status, take.error_code)
    if (!refusal || refusal === 'sound') fail(409, 'not_refused', 'This take has no reportable reference refusal.')
    if (!(take.manifest.references ?? []).some((ref: { assetId: string }) => ref.assetId === body.data.assetId))
      fail(400, 'not_a_reference', 'This reference was not used for this take.')
    const [asset] = await tx`SELECT id FROM assets WHERE id = ${body.data.assetId} AND owner_id = ${ownerId} AND deleted_at IS NULL`
    if (!asset) fail(404, 'not_found', 'Reference not found')
    const [existing] = await tx`SELECT id FROM studio_reference_reports WHERE owner_id = ${ownerId}
      AND asset_id = ${asset.id} AND provider_code = ${take.error_code} AND status = 'open'`
    if (existing) {
      await tx`UPDATE studio_reference_reports SET take_id = ${takeId}, note = ${body.data.note}, updated_at = now() WHERE id = ${existing.id}`
      return { id: existing.id as string, status: 'open' as const }
    }
    const [rate] = await tx`SELECT count(*)::int AS count FROM studio_reference_reports WHERE owner_id = ${ownerId} AND created_at > now() - interval '1 day'`
    if (rate!.count >= 50) fail(429, 'report_limit', 'You have reached the daily reference report limit.')
    const id = randomUUID()
    await tx`INSERT INTO studio_reference_reports(id, owner_id, asset_id, take_id, provider_code, note)
      VALUES (${id}, ${ownerId}, ${asset.id}, ${takeId}, ${take.error_code}, ${body.data.note})`
    return { id, status: 'open' as const }
  })
}

/** The HTTP caller requires the administrator role before invoking this operation. */
export async function resolveReferenceReport(id: string) {
  if (!ASSET_ID.test(id)) fail(404, 'not_found', 'Report not found.')
  return getDb().begin(async tx => {
    const [row] = await tx`SELECT owner_id FROM studio_reference_reports WHERE id = ${id}`
    if (!row) fail(404, 'not_found', 'Report not found.')
    await lockOwner(tx, row.owner_id)
    const [report] = await tx`UPDATE studio_reference_reports SET status = 'resolved', updated_at = now() WHERE id = ${id} RETURNING id, status`
    return report!
  })
}
