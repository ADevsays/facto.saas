import { supabase } from '~/server/lib/supabase'
import { getHuntActor } from '../../../../services/actor.service'
import { isStartupFounder, publicAuthorName, requireHuntAccount } from '../../../../services/account.service'
import { enforceHuntLimit } from '../../../../services/rate-limit.service'
import { filterHuntComment } from '../../../../services/comment-filter.service'
import { readHuntBody, requireHunt, requireUuid } from '../../../../utils/http'

// Comentar requiere cuenta (OTP). Calificar es opcional y viaja en la misma acción: `rating` 1–5.
export default defineEventHandler(async (event) => {
  requireHunt(event)
  const entryId = requireUuid(getRouterParam(event, 'id') || undefined)
  const body = await readHuntBody<{ body?: unknown; parentId?: unknown; rating?: unknown }>(event, 8 * 1024)
  const account = await requireHuntAccount(event)
  const hasRating = body.rating !== undefined && body.rating !== null
  if (hasRating && (!Number.isInteger(body.rating) || Number(body.rating) < 1 || Number(body.rating) > 5)) {
    throw createError({ statusCode: 422, statusMessage: 'Invalid rating', data: { code: 'invalid_rating' } })
  }
  const result = filterHuntComment(body?.body)
  if (result.decision === 'reject') throw createError({ statusCode: 422, statusMessage: 'Comment rejected', data: { code: 'comment_rejected', reason: result.reason } })
  const parentId = body.parentId == null ? null : requireUuid(String(body.parentId))

  const { data: entry } = await supabase.from('hunt_entries').select('id,saas_id,saas_entries!inner(founder_id,founder_email)').eq('id', entryId).eq('status', 'published').maybeSingle()
  if (!entry) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })
  const startup = Array.isArray(entry.saas_entries) ? entry.saas_entries[0] : entry.saas_entries
  const founder = isStartupFounder(account, startup)

  const actorId = await getHuntActor(event, true)
  if (!actorId) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  await enforceHuntLimit(event, account.id, 'comment_10m', 5, 30, 600)
  await enforceHuntLimit(event, account.id, 'comment_day', 30, 1000, 86400)
  const { data: duplicate } = await supabase.from('hunt_comments').select('id').eq('entry_id', entryId).eq('account_id', account.id).eq('body', result.normalizedBody).gte('created_at', new Date(Date.now() - 10 * 60_000).toISOString()).limit(1)
  if (duplicate?.length) throw createError({ statusCode: 422, statusMessage: 'Duplicate comment', data: { code: 'comment_rejected', reason: 'duplicate' } })

  // Si ya existe el comentario del fundador, la base de datos publica el nuevo como respuesta suya (hilo del fundador).
  const { data, error } = await supabase.rpc('hunt_create_comment', {
    p_entry_id: entryId, p_actor_id: actorId, p_account_id: account.id, p_parent_id: parentId,
    p_author_name: publicAuthorName(account), p_body: result.normalizedBody, p_review: result.decision === 'review',
    p_founder_id: founder ? (startup?.founder_id ?? account.founderId) : account.founderId, p_is_founder: founder
  })
  if (error || !data) {
    const depth = error?.message.includes('comment_depth_exceeded')
    throw createError({ statusCode: depth ? 422 : 404, statusMessage: 'Unable to create comment', data: { code: depth ? 'comment_depth_exceeded' : 'comment_rejected' } })
  }

  let rating: { viewerRating: number; ratingAverage: number; ratingCount: number } | null = null
  if (hasRating) {
    const saved = await supabase.rpc('hunt_set_rating_account', { p_saas_id: entry.saas_id, p_account_id: account.id, p_actor_id: actorId, p_rating: body.rating })
    if (!saved.error && saved.data?.[0]) rating = { viewerRating: saved.data[0].viewer_rating, ratingAverage: Number(saved.data[0].rating_average), ratingCount: saved.data[0].rating_count }
  }
  return { id: data.id, status: data.status, body: data.body, authorName: data.author_name, parentId: data.parent_id, rootId: data.root_id, depth: data.depth, createdAt: data.created_at, rating }
})
