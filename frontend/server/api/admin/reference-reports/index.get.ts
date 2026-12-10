import { defineEventHandler } from 'h3'
import { requireAdmin } from '../../../utils/auth'
import { getDb } from '../../../utils/db'
export default defineEventHandler(async event => {
  await requireAdmin(event)
  return { reports: await getDb()`SELECT r.id, r.owner_id AS "ownerId", r.asset_id AS "assetId", r.take_id AS "takeId",
    r.provider_code AS "providerCode", r.note, r.status, r.created_at AS "createdAt", r.updated_at AS "updatedAt", a.name
    FROM studio_reference_reports r JOIN assets a ON a.id = r.asset_id WHERE r.status = 'open'
    ORDER BY r.updated_at DESC LIMIT 100` }
})
