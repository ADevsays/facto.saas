import { supabase } from '~/server/lib/supabase'
import { aggregatePopularCategories, normalizePopularLimit, type PopularCategoryRow } from '~/modules/ranking/utils/popular-categories'

const PAGE_SIZE = 1000
const MAX_ROWS = 20_000

export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    'Cache-Control': 'public, max-age=0, s-maxage=900, stale-while-revalidate=86400',
    'CDN-Cache-Control': 'max-age=900, stale-while-revalidate=86400',
    'Vercel-CDN-Cache-Control': 's-maxage=900, stale-while-revalidate=86400'
  })

  const limit = normalizePopularLimit(getQuery(event).limit)
  const rows: PopularCategoryRow[] = []

  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('saas_entries')
      .select('views, categories!saas_categories!inner ( name, slug )')
      .eq('status', 'published')
      .not('is_incognito', 'is', true)
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)

    if (error) throw createError({ statusCode: 503, message: 'Categorías populares no disponibles' })

    const page = (data ?? []) as unknown as PopularCategoryRow[]
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
  }

  return aggregatePopularCategories(rows, limit)
})
