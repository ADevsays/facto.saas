import { supabase } from '~/server/lib/supabase'
import { readHuntBody, requireHunt, requireUuid } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const body = await readHuntBody<{ commentId?: string; status?: string; reason?: string }>(event)
  const commentId = requireUuid(body?.commentId)
  const allowed = ['published', 'pending_review', 'hidden', 'deleted']
  if (!allowed.includes(String(body?.status))) throw createError({ statusCode: 422, statusMessage: 'Invalid moderation status' })
  const { error } = await supabase.rpc('hunt_update_comment_status', {
    p_comment_id: commentId, p_status: body.status, p_reason: typeof body.reason === 'string' ? body.reason.slice(0, 500) : null
  })
  if (error) throw createError({ statusCode: 404, statusMessage: 'Comment not found or status transition rejected' })
  return { updated: true }
})
