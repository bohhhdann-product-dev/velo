import { defineEventHandler } from 'h3'
import { requireIdentity } from '../../utils/auth'
import { getLegalStatus } from '../../services/legal'

export default defineEventHandler(async event => {
  const user = await requireIdentity(event)
  return getLegalStatus(user.id)
})
