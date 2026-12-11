import { supabase } from '~/server/lib/supabase'
import { isHuntEnabled } from '../../../const/config'
import { normalizeWinnersLimit, pickRecentWinners, type HuntWinnerRow } from '../../../utils/winners'
import type { HuntWinnerItem } from '../../../types'

// Ganadores anteriores del riel derecho: ganador de cada uno de los últimos días con
// lanzamientos ya cerrados (ver modules/hunt/utils/winners.ts). Público y sin datos del
// visitante, así que se cachea 5 minutos en CDN.
// Lectura por bloques: el orden de BD es el mismo de /hunt (fecha desc y, dentro del día, el de
// compareHuntRank). Así el primer registro de cada día es su ganador aunque el día ocupe varios bloques.
const PAGE_SIZE = 500
const MAX_PAGES = 20

function dateBogota(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

export default defineEventHandler(async (event): Promise<HuntWinnerItem[]> => {
  if (!isHuntEnabled()) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'hunt_disabled' } })
  setResponseHeaders(event, {
    'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=900',
    'CDN-Cache-Control': 'max-age=300, stale-while-revalidate=900',
    'Vercel-CDN-Cache-Control': 's-maxage=300, stale-while-revalidate=900'
  })

  const limit = normalizeWinnersLimit(getQuery(event).limit)
  const today = dateBogota()

  // Se piden bloques hasta tener limit + 1 días distintos: los limit primeros ya están completos.
  const rows: (HuntWinnerRow & { saas_entries: any })[] = []
  const days = new Set<string>()
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE
    const { data, error } = await supabase.from('hunt_entries')
      .select('id,launch_date,launched_at,vote_score,upvotes_count,rating_average,saas_entries!inner(name,slug,logo_url,website_url,status,is_incognito)')
      .eq('status', 'published')
      .eq('saas_entries.status', 'published')
      .eq('saas_entries.is_incognito', false)
      .lt('launch_date', today)
      .order('launch_date', { ascending: false })
      .order('vote_score', { ascending: false, nullsFirst: false })
      .order('upvotes_count', { ascending: false, nullsFirst: false })
      .order('rating_average', { ascending: false, nullsFirst: false })
      .order('launched_at', { ascending: true, nullsFirst: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw createError({ statusCode: 503, statusMessage: 'Hunt winners unavailable' })

    const chunk = (data ?? []) as unknown as (HuntWinnerRow & { saas_entries: any })[]
    rows.push(...chunk)
    for (const row of chunk) days.add(row.launch_date)
    if (chunk.length < PAGE_SIZE || days.size > limit) break
  }

  return pickRecentWinners(rows, today, limit).map((row) => {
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
