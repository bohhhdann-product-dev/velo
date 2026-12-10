import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { requireUser } from '../../../utils/auth'
import { createAudioFix } from '../../../services/audio/service'
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  return createAudioFix(user.id, getRouterParam(event, 'takeId') ?? '', await readBody(event))
})
