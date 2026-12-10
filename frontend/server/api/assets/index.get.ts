import { defineEventHandler, getQuery } from 'h3'
import { requireUser } from '../../utils/auth'
import { listAssets } from '../../services/media'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const query = getQuery(event)
  return { assets: await listAssets(user.id, { mediaType: query.mediaType, search: query.search }) }
})
