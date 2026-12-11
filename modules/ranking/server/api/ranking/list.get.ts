import type { H3Event } from 'h3'
import { fetchCountryStartups, fetchRankingPage, fetchSaasList } from '~/modules/ranking/server/services/ranking'
import type { ListQueryParams, SortOption } from '~/modules/ranking/types'

function toPageNumber(value: unknown, fallback: number) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : fallback
}

// Incógnito: por defecto fuera del listado. Solo el admin (x-admin-key) puede pedir excludeIncognito=false.
function canIncludeIncognito(event: H3Event): boolean {
  const adminKey = process.env.ADMIN_SECRET_KEY
  return Boolean(adminKey) && getHeader(event, 'x-admin-key') === adminKey
}

export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    'Cache-Control': 'private, no-store, max-age=0',
    'CDN-Cache-Control': 'no-store',
    'Vercel-CDN-Cache-Control': 'no-store'
  })

  const query = getQuery(event)

  if (query.scope === 'country') {
    const country = typeof query.country === 'string' ? query.country : ''
    if (!country) throw createError({ statusCode: 400, message: 'Country is required' })
    return fetchCountryStartups({
      country,
      limit: Math.min(Math.max(toPageNumber(query.limit, 12), 1), 24),
      offset: toPageNumber(query.offset, 0)
    })
  }

  if (query.scope === 'home') {
    const rankingLimit = Math.min(Math.max(toPageNumber(query.rankingLimit, 10), 1), 30)
    const rankingOffset = toPageNumber(query.rankingOffset, 0)

    if (query.rankingOnly === 'true') {
      return fetchSaasList({ sort: 'mrr', limit: rankingLimit, offset: rankingOffset, excludeIncognito: true, onlyWithRevenue: true })
    }

    const [ranking, recent] = await Promise.all([
      fetchSaasList({ sort: 'mrr', limit: rankingLimit, offset: rankingOffset, excludeIncognito: true, onlyWithRevenue: true }),
      fetchSaasList({ sort: 'latest', limit: 6 }),
    ])
    return [...new Map([...ranking, ...recent].map(item => [item.id, item])).values()]
  }

  if (query.scope === 'ranking') {
    // Cursor (fase, offset de BD): con dinero primero y después el resto. El cliente no reordena.
    const page = await fetchRankingPage({
      phase: query.phase === 'views' ? 'views' : 'revenue',
      offset: toPageNumber(query.offset, 0),
      limit: toPageNumber(query.limit, 5),
    })
    setResponseHeader(event, 'X-Ranking-Phase', page.phase)
    setResponseHeader(event, 'X-Ranking-Next-Offset', String(page.nextOffset))
    setResponseHeader(event, 'X-Ranking-Exhausted', String(page.exhausted))
    return page.items
  }

  const params: ListQueryParams = {
    sort: (query.sort as SortOption) ?? 'mrr',
    category: query.category as string | undefined,
    country: query.country as string | undefined,
    countries: typeof query.countries === 'string' ? query.countries.split(',').filter(Boolean) : undefined,
    provider: query.provider as ListQueryParams['provider'],
    q: query.q as string | undefined,
    limit: toPageNumber(query.limit, 100),
    offset: toPageNumber(query.offset, 0),
    excludeIncognito: !(query.excludeIncognito === 'false' && canIncludeIncognito(event)),
  }

  return fetchSaasList(params)
})
