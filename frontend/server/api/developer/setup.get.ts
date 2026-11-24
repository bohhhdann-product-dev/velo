import { defineEventHandler, getRequestURL } from 'h3'
import { developerError, requireCredentialManager } from '../../utils/developer-auth'
import { developerSetup } from '../../services/developer/setup'

export default defineEventHandler(async event => {
  try {
    await requireCredentialManager(event)
    return await developerSetup(
      getRequestURL(event, { xForwardedHost: false, xForwardedProto: false }),
      event.node.req.socket.localAddress,
    )
  } catch (error) { developerError(error) }
})
