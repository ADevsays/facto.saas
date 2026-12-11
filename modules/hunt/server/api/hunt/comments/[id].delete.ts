import { supabase } from '~/server/lib/supabase'
import { getHuntActor } from '../../../services/actor.service'
import { requireHunt, requireUuid } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const id = requireUuid(getRouterParam(event, 'id'))
  const actorId = await getHuntActor(event)
  if (!actorId) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  const { error } = await supabase.rpc('hunt_delete_comment', { p_comment_id: id, p_actor_id: actorId })
  if (error) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return { deleted: true }
})
