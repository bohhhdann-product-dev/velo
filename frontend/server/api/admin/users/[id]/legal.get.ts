import { defineEventHandler, getRouterParam } from 'h3'
import { requireAdmin } from '../../../../utils/auth'
import { getLegalHistory } from '../../../../services/legal'

export default defineEventHandler(async event => {
  const actor = await requireAdmin(event)
  return getLegalHistory(actor.id, getRouterParam(event, 'id') ?? '')
})
