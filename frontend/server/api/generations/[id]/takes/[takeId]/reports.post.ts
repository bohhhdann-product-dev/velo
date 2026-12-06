import { defineEventHandler, getRouterParam } from 'h3'
import { requireUser } from '../../../../../utils/auth'
import { readJsonBody } from '../../../../../utils/request'
import { reportReference } from '../../../../../services/reference-reports'
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  return reportReference(user.id, getRouterParam(event, 'id') ?? '', getRouterParam(event, 'takeId') ?? '', await readJsonBody(event, 8192))
})
