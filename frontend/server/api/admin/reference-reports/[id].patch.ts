import { defineEventHandler, getRouterParam } from 'h3'
import { requireAdmin } from '../../../utils/auth'
import { readJsonBody } from '../../../utils/request'
import { ASSET_ID, fail } from '../../../services/media'
import { resolveReferenceReport } from '../../../services/reference-reports'
export default defineEventHandler(async event => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'id') ?? ''
  if (!ASSET_ID.test(id)) fail(404, 'not_found', 'Report not found.')
  const body = await readJsonBody(event, 1024) as { status?: unknown } | null
  if (body?.status !== 'resolved') fail(400, 'invalid_report_status', 'Only resolved status is supported.')
  return resolveReferenceReport(id)
})
