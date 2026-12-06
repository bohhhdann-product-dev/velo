import { defineEventHandler, getRouterParam } from 'h3'
import { requireAdmin } from '../../../utils/auth'
import { readJsonBody } from '../../../utils/request'
import { getDb } from '../../../utils/db'
import { ASSET_ID, fail } from '../../../services/media'
export default defineEventHandler(async event => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'id') ?? ''
  if (!ASSET_ID.test(id)) fail(404, 'not_found', 'Report not found.')
  const body = await readJsonBody(event, 1024) as { status?: unknown } | null
  if (body?.status !== 'resolved') fail(400, 'invalid_report_status', 'Only resolved status is supported.')
  const [report] = await getDb()`UPDATE studio_reference_reports SET status = 'resolved', updated_at = now() WHERE id = ${id} RETURNING id, status`
  if (!report) fail(404, 'not_found', 'Report not found.')
  return report
})
