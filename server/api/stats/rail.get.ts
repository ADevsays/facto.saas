import { supabase } from '~/server/lib/supabase'
import { getDailyViewsMap } from '~/server/lib/dailyViews'
import { isHuntEnabled } from '~/modules/hunt/const/config'
import { bogotaDate, mondayOf, addDays } from '~/modules/hunt/utils/week'
import {
  aggregateCountryRevenue,
  normalizeRailCountriesLimit,
  summarizeRailStats,
  type RailEntryRow,
  type RailOverview
} from '~/modules/ranking/utils/rail-overview'

// Datos de las tarjetas "Mundial" y "Estadísticas" del riel derecho en una sola respuesta
// (un único recorrido de saas_entries). Caché CDN de 15 minutos, como /api/categories/popular.
const PAGE_SIZE = 1000
const MAX_ROWS = 20_000

export default defineEventHandler(async (event): Promise<RailOverview> => {
  setResponseHeaders(event, {
    'Cache-Control': 'public, max-age=0, s-maxage=900, stale-while-revalidate=86400',
    'CDN-Cache-Control': 'max-age=900, stale-while-revalidate=86400',
    'Vercel-CDN-Cache-Control': 's-maxage=900, stale-while-revalidate=86400'
  })

  const limit = normalizeRailCountriesLimit(getQuery(event).limit)
  const today = bogotaDate()
  const monday = mondayOf(today)

  const huntCount = isHuntEnabled()
    ? supabase.from('hunt_entries').select('id,saas_entries!inner(id)', { count: 'exact', head: true })
      .eq('status', 'published').eq('saas_entries.status', 'published').eq('saas_entries.is_incognito', false)
      .gte('launch_date', monday).lte('launch_date', addDays(monday, 6))
    : null

  const [rows, dailyViews, hunt] = await Promise.all([
    (async () => {
      const all: RailEntryRow[] = []
      for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
        const { data, error } = await supabase
          .from('saas_entries')
          .select('revenue, mrr, is_incognito, payment_providers ( slug ), countries!saas_countries ( name, slug, flag, iso_code )')
          .eq('status', 'published')
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1)
        if (error) throw createError({ statusCode: 503, message: 'Rail overview unavailable' })
        const page = (data ?? []) as unknown as RailEntryRow[]
        all.push(...page)
        if (page.length < PAGE_SIZE) break
      }
      return all
    })(),
    getDailyViewsMap().catch(() => new Map<string, number>()),
    huntCount ? Promise.resolve(huntCount).catch(() => null) : Promise.resolve(null)
  ])

  const huntLaunchesWeek = hunt && !hunt.error && typeof hunt.count === 'number' ? hunt.count : null
  return {
    countries: aggregateCountryRevenue(rows, limit),
    stats: summarizeRailStats(rows, dailyViews, today, huntLaunchesWeek)
  }
})
