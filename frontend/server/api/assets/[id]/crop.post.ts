import { defineEventHandler, getRouterParam, setResponseStatus } from 'h3'
import { requireUser } from '../../../utils/auth'
import { readJsonBody } from '../../../utils/request'
import { createImageCrop } from '../../../services/image-crops'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const asset = await createImageCrop(user.id, getRouterParam(event, 'id') ?? '', await readJsonBody(event, 4096))
  setResponseStatus(event, 201)
  return { asset }
})
