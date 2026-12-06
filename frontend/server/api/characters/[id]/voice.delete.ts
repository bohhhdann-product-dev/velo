import { defineEventHandler, getRouterParam } from 'h3'
import { requireUser } from '../../../utils/auth'
import { removeCharacterVoice } from '../../../services/audio/voices'
export default defineEventHandler(async event => {
  const user = await requireUser(event), id = getRouterParam(event, 'id') ?? ''
  return removeCharacterVoice(user.id, id)
})
