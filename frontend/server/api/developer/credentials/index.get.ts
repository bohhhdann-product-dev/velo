import { defineEventHandler } from 'h3'
import { requireCredentialManager, developerError } from '../../../utils/developer-auth'
import { listCredentials } from '../../../services/developer/credentials'
export default defineEventHandler(async event => {
  try { return await listCredentials((await requireCredentialManager(event)).id) }
  catch (error) { developerError(error) }
})
