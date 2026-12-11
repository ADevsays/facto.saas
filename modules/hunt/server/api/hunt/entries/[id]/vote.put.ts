import { NotifierOrchestrator } from '~/modules/notifier/server/services/notifier.orchestrator'
import { supabase } from '~/server/lib/supabase'
import { getHuntActor } from '../../../../services/actor.service'
import { isHuntEntryFounder } from '../../../../services/owner.service'
import { enforceHuntLimit } from '../../../../services/rate-limit.service'
import { getHuntVoterKey } from '../../../../services/voter-key.service'
import { readHuntBody, requireHunt, requireUuid } from '../../../../utils/http'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const id = requireUuid(getRouterParam(event, 'id') || undefined)
  const body = await readHuntBody<{ value?: unknown; device?: unknown }>(event, 1024)
  if (body?.value !== 1 && body?.value !== -1) {
    throw createError({ statusCode: 422, statusMessage: 'Invalid vote', data: { code: 'invalid_vote' } })
  }
  // Límites antes de crear el actor: la búsqueda no crea filas para peticiones que luego se rechazan.
  const existingActorId = await getHuntActor(event, false)
  await enforceHuntLimit(event, existingActorId, 'vote', 30, 120, 60)
  const actorId = await getHuntActor(event, true)
  if (!actorId) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  // Tope diario por actor y por IP (p. ej. 20 peticiones de voto al día): sin identidad de dispositivo fiable,
  // esto es lo que limita cuántos votos puede emitir una misma persona o red al día.
  await enforceHuntLimit(event, actorId, 'vote-day', 20, 20, 24 * 60 * 60)
  // Clave de votante derivada del actor del servidor (el cliente no la controla).
  const voterKey = getHuntVoterKey(event, actorId)
  // Una fundadora no vota su propia startup (la sesión de fundador demuestra la propiedad).
  if (await isHuntEntryFounder(event, id)) {
    throw createError({ statusCode: 403, statusMessage: 'Founders cannot vote their own startup', data: { code: 'owner_vote_forbidden' } })
  }
  const { data, error } = await supabase.rpc('hunt_cast_vote', {
    p_entry_id: id,
    p_actor_id: actorId,
    p_value: body.value,
    p_voter_key: voterKey
  })
  const message = error?.message || ''
  if (message.includes('already_voted')) {
    throw createError({ statusCode: 409, statusMessage: 'Already voted from this device', data: { code: 'already_voted' } })
  }
  if (error || !data?.[0]) throw createError({ statusCode: message.includes('entry_not_found') ? 404 : 503, statusMessage: 'Unable to save vote', data: { code: message.includes('entry_not_found') ? 'entry_not_found' : 'hunt_unavailable' } })
  const result = data[0]
  // Reactive Hunt votes milestone (fire-and-forget; only upvotes can cross a threshold)
  if (body.value === 1 && typeof result.upvotes === 'number') {
    new NotifierOrchestrator().notifyHuntVotesMilestoneReactive({
      entryId: id,
      previousVotes: result.upvotes - 1,
      votes: result.upvotes,
      position: result.entry_position != null ? Number(result.entry_position) : null
    }).catch(e => console.error('[Hunt] Error notifying votes milestone:', e))
  }
  return { viewerVote: result.viewer_vote, score: result.vote_score, upvotes: result.upvotes, downvotes: result.downvotes, position: result.entry_position }
})
