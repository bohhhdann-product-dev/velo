import { defineEventHandler } from 'h3'
import { requireUser } from '../../utils/auth'
import { receiveVideoUpload } from '../../services/media-video'
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  return receiveVideoUpload(user.id, event)
})
