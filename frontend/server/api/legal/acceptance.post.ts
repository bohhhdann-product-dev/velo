import { defineEventHandler } from 'h3'
import { requireIdentity } from '../../utils/auth'
import { readJsonBody } from '../../utils/request'
import { legalRequestContext } from '../../utils/legal-context'
import { acceptLegalRelease } from '../../services/legal'

export default defineEventHandler(async event => {
  const user = await requireIdentity(event)
  const input = await readJsonBody(event, 4096)
  return acceptLegalRelease(user.id, input, legalRequestContext(event))
})
