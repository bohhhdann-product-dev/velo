import { defineEventHandler } from 'h3'
import { requireCredentialManager, developerError } from '../../../utils/developer-auth'
import { readJsonBody } from '../../../utils/request'
import { createCredential } from '../../../services/developer/credentials'
export default defineEventHandler(async event => {
  try { return await createCredential((await requireCredentialManager(event, true)).id, await readJsonBody(event, 2048)) }
  catch (error) { developerError(error) }
})
