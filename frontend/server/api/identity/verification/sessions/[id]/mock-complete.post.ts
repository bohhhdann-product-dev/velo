import { defineEventHandler, getRouterParam } from 'h3'
import { requireUser } from '../../../../../utils/auth'
import { readJsonBody } from '../../../../../utils/request'
import { assertMockIdentityRequest } from '../../../../../utils/identity-local'
import { completeMockIdentityVerification } from '../../../../../services/identity-verification'

export default defineEventHandler(async event => {
  assertMockIdentityRequest(event)
  const user = await requireUser(event)
  return { verification: await completeMockIdentityVerification(user.id, getRouterParam(event, 'id') ?? '', await readJsonBody(event, 4096)) }
})
