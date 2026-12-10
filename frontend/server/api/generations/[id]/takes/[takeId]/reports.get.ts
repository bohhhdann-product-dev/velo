import { defineEventHandler, getRouterParam } from 'h3'
import { requireUser } from '../../../../../utils/auth'
import { referenceReportTargets } from '../../../../../services/reference-reports'
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  return referenceReportTargets(user.id, getRouterParam(event, 'id') ?? '', getRouterParam(event, 'takeId') ?? '')
})
