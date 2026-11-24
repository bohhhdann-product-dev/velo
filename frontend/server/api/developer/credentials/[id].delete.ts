import { defineEventHandler, getRouterParam } from 'h3'
import { requireCredentialManager, developerError } from '../../../utils/developer-auth'
import { revokeCredential } from '../../../services/developer/credentials'
export default defineEventHandler(async event => {
  try { return await revokeCredential((await requireCredentialManager(event)).id, getRouterParam(event, 'id') ?? '') }
  catch (error) { developerError(error) }
})
