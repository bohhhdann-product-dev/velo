import { defineEventHandler } from 'h3'
import { requireUser } from '../../../utils/auth'
import { getIdentityVerification } from '../../../services/identity-verification'

export default defineEventHandler(async event => {
  const user = await requireUser(event)
  return { verification: await getIdentityVerification(user.id) }
})
