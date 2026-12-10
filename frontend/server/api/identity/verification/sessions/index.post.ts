import { defineEventHandler } from 'h3'
import { requireUser } from '../../../../utils/auth'
import { readJsonBody } from '../../../../utils/request'
import { assertMockIdentityRequest } from '../../../../utils/identity-local'
import { startIdentityVerification } from '../../../../services/identity-verification'

export default defineEventHandler(async event => {
  assertMockIdentityRequest(event)
  const user = await requireUser(event)
  return { verification: await startIdentityVerification(user.id, await readJsonBody(event, 4096)) }
})
