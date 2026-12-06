import { defineEventHandler, setResponseStatus } from 'h3'
import { requireUser } from '../../utils/auth'
import { receiveVideoUpload } from '../../services/media-video'
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  const asset = await receiveVideoUpload(user.id, event)
  setResponseStatus(event, 201)
  return { asset }
})
