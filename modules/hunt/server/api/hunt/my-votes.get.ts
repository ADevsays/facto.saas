import { supabase } from '~/server/lib/supabase'
import { getHuntActor } from '../../services/actor.service'
import { requireHunt } from '../../utils/http'

// Voto propio y contadores frescos de algunas entradas (home: Últimos lanzamientos).
// Depende de la cookie del visitante, por eso requireHunt envía private, no-store y nunca se cachea en el CDN.
// No crea actor: sin cookie no se escribe nada. Sin ids válidos no se consulta la BD.
const MAX_IDS = 20
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const raw = String(getQuery(event).ids ?? '')
  const ids = [...new Set(raw.split(',').map(id => id.trim()).filter(id => UUID_PATTERN.test(id)))].slice(0, MAX_IDS)
  if (!ids.length) return { votes: {}, counters: {} }

  const actorId = await getHuntActor(event)
  const [votesResult, countersResult] = await Promise.all([
    actorId
      ? supabase.from('hunt_votes').select('entry_id,value').eq('actor_id', actorId).in('entry_id', ids)
      : Promise.resolve({ data: [], error: null }),
    supabase.from('hunt_entries').select('id,vote_score,upvotes_count,downvotes_count').eq('status', 'published').in('id', ids)
  ])
  if (votesResult.error || countersResult.error) throw createError({ statusCode: 503, statusMessage: 'Hunt votes unavailable' })

  const votes: Record<string, -1 | 1> = {}
  for (const row of (votesResult.data || []) as any[]) votes[row.entry_id] = row.value
  const counters: Record<string, { score: number; upvotes: number; downvotes: number }> = {}
  for (const row of (countersResult.data || []) as any[]) {
    counters[row.id] = { score: row.vote_score ?? 0, upvotes: row.upvotes_count ?? 0, downvotes: row.downvotes_count ?? 0 }
  }
  return { votes, counters }
})
