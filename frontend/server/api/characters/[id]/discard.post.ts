import { defineEventHandler, getRouterParam } from 'h3'
import { readJsonBody } from '../../../utils/request'
import { requireUser } from '../../../utils/auth'
import { discardCharacterDraft } from '../../../services/characters'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return { character: await discardCharacterDraft(user.id, getRouterParam(event, 'id') ?? '', await readJsonBody(event, 1024)) }
})
