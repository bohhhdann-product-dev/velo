import { defineEventHandler, getRouterParam } from 'h3'
import { requireUser } from '../../../utils/auth'
import { readVoiceUpload, uploadCharacterVoice, getCharacterVoice } from '../../../services/audio/voices'
export default defineEventHandler(async event => {
  const user = await requireUser(event), id = getRouterParam(event, 'id') ?? ''
  await getCharacterVoice(user.id, id)
  return uploadCharacterVoice(user.id, id, await readVoiceUpload(event))
})
