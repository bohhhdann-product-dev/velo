import { defineEventHandler, getRouterParam } from 'h3'
import { requireUser } from '../../../utils/auth'
import { getCharacterVoice } from '../../../services/audio/voices'
export default defineEventHandler(async event => {
  const user = await requireUser(event), id = getRouterParam(event, 'id') ?? ''
  return getCharacterVoice(user.id, id)
})
