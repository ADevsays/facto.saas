import { supabase } from '~/server/lib/supabase'
import { isHuntEnabled } from '../../../const/config'
import { normalizeWinnersLimit, type HuntWinnerRow } from '../../../utils/winners'
import type { HuntWinnerItem } from '../../../types'

// Ganadores anteriores del riel derecho: ranking total por votos de todos los lanzamientos publicados
// (ver modules/hunt/utils/winners.ts). Público y sin datos del visitante, así que se cachea 5 minutos en CDN.
export default defineEventHandler(async (event): Promise<HuntWinnerItem[]> => {
  if (!isHuntEnabled()) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'hunt_disabled' } })
  setResponseHeaders(event, {
    'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=900',
    'CDN-Cache-Control': 'max-age=300, stale-while-revalidate=900',
    'Vercel-CDN-Cache-Control': 's-maxage=300, stale-while-revalidate=900'
  })

  const limit = normalizeWinnersLimit(getQuery(event).limit)

  const { data, error } = await supabase.from('hunt_entries')
    .select('id,launch_date,launched_at,vote_score,upvotes_count,rating_average,saas_entries!inner(name,slug,logo_url,website_url,status,is_incognito)')
    .eq('status', 'published')
    .eq('saas_entries.status', 'published')
    .eq('saas_entries.is_incognito', false)
    .gt('vote_score', 0)
    .order('vote_score', { ascending: false, nullsFirst: false })
    .order('upvotes_count', { ascending: false, nullsFirst: false })
    .order('rating_average', { ascending: false, nullsFirst: false })
    .order('launched_at', { ascending: true, nullsFirst: true })
    .order('id', { ascending: true })
    .limit(limit)
  if (error) throw createError({ statusCode: 503, statusMessage: 'Hunt winners unavailable' })

  const rows = (data ?? []) as unknown as (HuntWinnerRow & { saas_entries: any })[]
  return rows.map(row => {
    const saas = Array.isArray(row.saas_entries) ? row.saas_entries[0] : row.saas_entries
    return {
      entryId: row.id,
      slug: saas.slug,
      name: saas.name,
      logoUrl: saas.logo_url,
      websiteUrl: saas.website_url,
      launchDate: row.launch_date,
      score: Number(row.vote_score) || 0
    }
  })
})
