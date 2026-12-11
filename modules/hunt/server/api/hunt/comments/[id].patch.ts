import { supabase } from '~/server/lib/supabase'
import { getHuntActor } from '../../../services/actor.service'
import { filterHuntComment } from '../../../services/comment-filter.service'
import { readHuntBody, requireHunt, requireUuid } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const id = requireUuid(getRouterParam(event, 'id'))
  const actorId = await getHuntActor(event)
  if (!actorId) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  const { data: comment } = await supabase.from('hunt_comments').select('id,body,created_at').eq('id', id).eq('actor_id', actorId).eq('status', 'published').maybeSingle()
  if (!comment || Date.now() - new Date(comment.created_at).getTime() > 15 * 60_000) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  const body = await readHuntBody<{ body?: unknown }>(event)
  const filtered = filterHuntComment(body?.body, [comment.body])
  if (filtered.decision !== 'allow') throw createError({ statusCode: 422, statusMessage: 'Comment rejected', data: { code: 'comment_rejected', reason: filtered.reason } })
  const { error } = await supabase.rpc('hunt_edit_comment', { p_comment_id: id, p_actor_id: actorId, p_body: filtered.normalizedBody })
  if (error) throw createError({ statusCode: 409, statusMessage: 'Comment cannot be edited', data: { code: 'comment_rejected' } })
  return { id, body: filtered.normalizedBody }
})
