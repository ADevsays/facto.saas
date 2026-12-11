import { supabase } from '~/server/lib/supabase'
import { getHuntActor } from '../../../../services/actor.service'
import { requireHuntAccount } from '../../../../services/account.service'
import { enforceHuntLimit } from '../../../../services/rate-limit.service'
import { readHuntBody, requireHunt, requireUuid } from '../../../../utils/http'

// Calificar requiere cuenta. Una cuenta tiene una sola calificación por startup: volver a calificar la actualiza.
export default defineEventHandler(async (event) => {
  requireHunt(event)
  const id = requireUuid(getRouterParam(event, 'id') || undefined)
  const body = await readHuntBody<{ rating?: unknown }>(event, 1024)
  if (!Number.isInteger(body?.rating) || Number(body.rating) < 1 || Number(body.rating) > 5) {
    throw createError({ statusCode: 422, statusMessage: 'Invalid rating', data: { code: 'invalid_rating' } })
  }
  const account = await requireHuntAccount(event)
  const { data: entry, error: entryError } = await supabase.from('hunt_entries').select('saas_id').eq('id', id).eq('status', 'published').maybeSingle()
  if (entryError || !entry) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })
  // El límite va antes de crear o actualizar el actor.
  await enforceHuntLimit(event, account.id, 'rating', 20, 80, 60)
  const actorId = await getHuntActor(event, true)
  if (!actorId) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  const { data, error } = await supabase.rpc('hunt_set_rating_account', { p_saas_id: entry.saas_id, p_account_id: account.id, p_actor_id: actorId, p_rating: body.rating })
  if (error || !data?.[0]) throw createError({ statusCode: 503, statusMessage: 'Unable to save rating' })
  return { viewerRating: data[0].viewer_rating, ratingAverage: Number(data[0].rating_average), ratingCount: data[0].rating_count }
})
