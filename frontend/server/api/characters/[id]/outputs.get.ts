import { defineEventHandler, getRouterParam } from 'h3'
import { requireUser } from '../../../utils/auth'
import { listCharacterOutputs } from '../../../services/character-outputs'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return { outputs: await listCharacterOutputs(user.id, getRouterParam(event, 'id') ?? '') }
})
