import { defineEventHandler, getQuery, getRouterParam, setHeader } from 'h3'
import { developerError, requireDeveloper } from '../../utils/developer-auth'
import { readJsonBody } from '../../utils/request'
import { developerOperation, operationScope } from '../../services/developer/operations'

export default defineEventHandler(async event => {
  try {
    const path = getRouterParam(event, 'path') ?? ''
    const user = await requireDeveloper(event, operationScope(event.method, path))
    return await developerOperation(user.id, event.method, path, getQuery(event),
      event.method === 'POST' ? await readJsonBody(event, 1024) : undefined)
  } catch (error) {
    if ((error as { statusCode?: number })?.statusCode === 429) setHeader(event, 'Retry-After', 60)
    developerError(error)
  }
})
