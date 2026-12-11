import { createHmac, timingSafeEqual } from 'node:crypto'
import { supabase } from '~/server/lib/supabase'
import { HUNT_MAX_PAGE_SIZE, HUNT_PAGE_SIZE, HUNT_PERIODS } from '../../../const/config'
import { getHuntActor } from '../../services/actor.service'
import { requireHunt } from '../../utils/http'
import { addDays, resolveWeekStart } from '../../../utils/week'

function dateBogota(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

function cursorSignature(payload: string, secret: string) {
  return createHmac('sha256', secret).update(payload).digest('base64url')
}

function decodeCursor(cursor: string | undefined, period: string, rankingDate: string, secret: string) {
  if (!cursor) return 0
  try {
    const [encoded, signature] = cursor.split('.')
    const payload = Buffer.from(encoded, 'base64url').toString()
    const expected = cursorSignature(payload, secret)
    const [cursorPeriod, cursorDate, cursorOffset] = payload.split(':')
    if (!signature || typeof cursorOffset !== 'string' || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected)) || cursorPeriod !== period || cursorDate !== rankingDate || !/^\d+$/.test(cursorOffset)) throw new Error('invalid')
    return Number(cursorOffset)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid cursor', data: { code: 'invalid_cursor' } })
  }
}

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const query = getQuery(event)
  const period = (HUNT_PERIODS as readonly string[]).includes(String(query.period)) ? String(query.period) : 'today'
  const limit = Math.floor(Math.max(1, Math.min(HUNT_MAX_PAGE_SIZE, Number(query.limit) || HUNT_PAGE_SIZE)))
  const config = useRuntimeConfig(event)
  const secret = String(config.huntIdentitySecret || '')
  if (secret.length < 32) throw createError({ statusCode: 503, statusMessage: 'Hunt is not configured' })

  const today = dateBogota()
  const end = new Date(`${today}T12:00:00Z`)
  const weekStart = new Date(end)
  weekStart.setUTCDate(weekStart.getUTCDate() - 6)
  const weekRequested = period === 'week' && query.start !== undefined
  const startDate = weekRequested ? resolveWeekStart(query.start, today) : period === 'week' ? dateBogota(weekStart) : today
  const endDate = weekRequested ? addDays(startDate, 6) : today
  const actorId = await getHuntActor(event)

  let base = supabase.from('hunt_entries')
    .select('id,saas_id,tagline,launch_date,launched_at,upvotes_count,downvotes_count,vote_score,rating_average,rating_count,comments_count,saas_entries!inner(id,name,slug,logo_url,website_url,status,is_incognito,founder_name,founder_id,founder:founders!saas_entries_founder_id_fkey(id,name,avatar_url),categories!saas_categories(name,slug))', { count: 'exact' })
    .eq('status', 'published')
    .eq('saas_entries.status', 'published')
    .eq('saas_entries.is_incognito', false)
    .order('vote_score', { ascending: false })
    .order('upvotes_count', { ascending: false })
    .order('rating_average', { ascending: false, nullsFirst: false })
    .order('launched_at', { ascending: true })
    .order('id', { ascending: true })
  if (period === 'today') base = base.eq('launch_date', today)
  if (period === 'week') base = base.gte('launch_date', startDate).lte('launch_date', endDate)

  let result = await base.range(0, 0)
  let rankingDate: string | null = period === 'all' ? null : period === 'today' ? today : startDate
  let fallback = false
  if (!result.error && (result.count || 0) === 0 && period === 'today') {
    const latest = await supabase.from('hunt_entries').select('launch_date,saas_entries!inner(id)').eq('status', 'published')
      .eq('saas_entries.status', 'published').eq('saas_entries.is_incognito', false)
      .order('launch_date', { ascending: false }).limit(1).maybeSingle()
    if (latest.data?.launch_date) {
      rankingDate = latest.data.launch_date
      fallback = rankingDate !== today
      base = supabase.from('hunt_entries')
        .select('id,saas_id,tagline,launch_date,launched_at,upvotes_count,downvotes_count,vote_score,rating_average,rating_count,comments_count,saas_entries!inner(id,name,slug,logo_url,website_url,status,is_incognito,founder_name,founder_id,founder:founders!saas_entries_founder_id_fkey(id,name,avatar_url),categories!saas_categories(name,slug))', { count: 'exact' })
        .eq('status', 'published').eq('launch_date', rankingDate)
        .eq('saas_entries.status', 'published').eq('saas_entries.is_incognito', false)
        .order('vote_score', { ascending: false }).order('upvotes_count', { ascending: false })
        .order('rating_average', { ascending: false, nullsFirst: false }).order('launched_at', { ascending: true }).order('id', { ascending: true })
      result = await base.range(0, 0)
    }
  }
  if (result.error) throw createError({ statusCode: 503, statusMessage: 'Hunt ranking unavailable' })
  const offset = decodeCursor(typeof query.cursor === 'string' ? query.cursor : undefined, period, rankingDate || 'all', secret)
  result = await base.range(offset, offset + limit - 1)
  if (result.error) throw createError({ statusCode: 503, statusMessage: 'Hunt ranking unavailable' })

  const rows = result.data || []
  const ids = rows.map((row: any) => row.id)
  let votes: any[] = []
  if (actorId && ids.length) {
    const { data } = await supabase.from('hunt_votes').select('entry_id,value').eq('actor_id', actorId).in('entry_id', ids)
    votes = data || []
  }
  const voteMap = new Map(votes.map(vote => [vote.entry_id, vote.value]))
  const items = rows.map((row: any, index: number) => {
    const saas = row.saas_entries
    const category = Array.isArray(saas.categories) ? saas.categories[0] : saas.categories
    const relFounder = Array.isArray(saas.founder) ? saas.founder[0] : saas.founder
    return {
      entryId: row.id, position: offset + index + 1, saasId: row.saas_id, slug: saas.slug,
      name: saas.name, logoUrl: saas.logo_url, websiteUrl: saas.website_url, tagline: row.tagline,
      category: category?.name || '', categorySlug: category?.slug || '', launchDate: row.launch_date,
      score: row.vote_score, upvotes: row.upvotes_count, downvotes: row.downvotes_count,
      viewerVote: voteMap.get(row.id) || 0, ratingAverage: row.rating_average === null ? null : Number(row.rating_average),
      ratingCount: row.rating_count, commentsCount: row.comments_count,
      founderName: relFounder?.name || saas.founder_name || null,
      founderAvatarUrl: relFounder?.avatar_url || null
    }
  })
  let firstLaunchDate: string | null = null
  if (weekRequested) {
    const first = await supabase.from('hunt_entries').select('launch_date,saas_entries!inner(id)').eq('status', 'published')
      .eq('saas_entries.status', 'published').eq('saas_entries.is_incognito', false)
      .order('launch_date', { ascending: true }).limit(1).maybeSingle()
    firstLaunchDate = first.data?.launch_date ?? null
  }
  const more = (result.count || 0) > offset + items.length
  const payload = `${period}:${rankingDate || 'all'}:${offset + limit}`
  const nextCursor = more ? `${Buffer.from(payload).toString('base64url')}.${cursorSignature(payload, secret)}` : null
  return { items, period, rankingDate, isFallbackDate: fallback, nextCursor, firstLaunchDate }
})
