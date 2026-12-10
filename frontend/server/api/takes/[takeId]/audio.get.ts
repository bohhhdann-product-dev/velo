import { defineEventHandler, getRouterParam } from 'h3'
import { requireUser } from '../../../utils/auth'
import { getTakeAudio } from '../../../services/audio/service'
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  return getTakeAudio(user.id, getRouterParam(event, 'takeId') ?? '')
})
