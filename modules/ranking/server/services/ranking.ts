import { supabase } from '~/server/lib/supabase'
import type { CountryStartupItem, CountryStartupPage, SaasListItem, ListQueryParams, SortOption } from '~/modules/ranking/types'
import { getPublicLogoUrl } from '~/server/utils/public-logo'
import { sanitizeSearchTerm } from '~/modules/ranking/utils/search-term'

const SORT_COLUMN: Record<SortOption, string> = {
  mrr: 'mrr',
  latest: 'published_at',
  views: 'views',
}

const DEFAULT_PAGE_SIZE = 100
const MAX_PAGE_SIZE = 200

function normalizePageSize(limit: number | undefined): number {
  if (!Number.isFinite(limit)) return DEFAULT_PAGE_SIZE
  return Math.min(Math.max(Math.floor(limit as number), 1), MAX_PAGE_SIZE)
}

function normalizeOffset(offset: number | undefined): number {
  if (!Number.isFinite(offset)) return 0
  return Math.max(Math.floor(offset as number), 0)
}

export function formatPersistedRevenue(revenue: unknown, _mrr: number | null, hasConnectedProvider: boolean): string | null {
  const numericRevenue = typeof revenue === 'number'
    ? revenue
    : typeof revenue === 'string' && revenue.trim() !== ''
      ? Number(revenue)
      : Number.NaN
  const value = hasConnectedProvider && Number.isFinite(numericRevenue) && numericRevenue >= 0 ? numericRevenue : null

  if (value === null) return null
  return `$${Math.round(value)}`
}

export async function fetchCountryStartups({ country, limit, offset }: {
  country: string
  limit: number
  offset: number
}): Promise<CountryStartupPage> {
  const { data, error } = await supabase
    .from('saas_entries')
    .select('name, slug, logo_url, website_url, revenue, payment_providers ( slug ), countries!saas_countries!inner (slug)')
    .eq('status', 'published')
    .not('is_incognito', 'is', true)
    .eq('countries.slug', country)
    .order('revenue', { ascending: false, nullsFirst: false })
    .range(offset, offset + limit)

  if (error) throw createError({ statusCode: 500, message: 'Ranking no disponible' })

  const rows = data || []
  const items: CountryStartupItem[] = rows.slice(0, limit).map(row => {
    const providerRelation = row.payment_providers as { slug?: string } | { slug?: string }[] | null
    const providerSlug = Array.isArray(providerRelation) ? providerRelation[0]?.slug : providerRelation?.slug
    const hasProvider = Boolean(providerSlug)
    const revenue = row.revenue === null || row.revenue === undefined || row.revenue === ''
      ? null
      : Number(row.revenue)
    return {
      name: row.name || 'Startup',
      slug: row.slug,
      logoUrl: getPublicLogoUrl(row.logo_url),
      websiteUrl: row.website_url || null,
      revenue: hasProvider && revenue !== null && Number.isFinite(revenue) && revenue >= 0 ? revenue : null,
      hasProvider
    }
  })

  return { items, hasMore: rows.length > limit }
}

function parseFormattedRevenue(revenue: string | null | undefined, _mrr: number | null): number {
  if (!revenue) return 0
  const amount = Number.parseFloat(revenue.replace(/[^0-9.]/g, ''))
  const multiplier = revenue.includes('M') ? 1_000_000 : revenue.includes('K') ? 1_000 : 1
  return (amount * multiplier) || 0
}

function mapRow(row: Record<string, unknown>, searchCategory?: string): SaasListItem {
  const cats = (row.categories as { name: string; slug: string }[]) || []
  let selectedCat = cats[0]
  if (searchCategory) {
    const matched = cats.find(c => c.slug === searchCategory)
    if (matched) selectedCat = matched
  }

  const countries = (row.countries as { name: string; slug: string; flag: string; iso_code?: string }[]) || []
  let selectedCountry = countries[0] || null
  const providerRelation = row.payment_providers as { slug?: string } | { slug?: string }[] | null
  const providerSlug = Array.isArray(providerRelation) ? providerRelation[0]?.slug : providerRelation?.slug
  // Incógnito: no se exponen MRR, facturación ni fundador, aunque la fila llegue a la respuesta.
  const isIncognito = row.is_incognito === true || row.is_incognito === 'true'
  const mrrValue = isIncognito || row.mrr === null ? null : Number(row.mrr)

  return {
    id: row.id as string,
    name: row.name as string | null,
    slug: (row.slug as string) || null,
    logoUrl: getPublicLogoUrl(row.logo_url),
    websiteUrl: row.website_url as string | null,
    founderName: isIncognito ? null : row.founder_name as string | null,
    founderAvatarUrl: (() => {
      const founder = row.founder as { avatar_url?: string | null } | { avatar_url?: string | null }[] | null
      const avatarUrl = Array.isArray(founder) ? founder[0]?.avatar_url : founder?.avatar_url
      return avatarUrl ? getPublicLogoUrl(avatarUrl) : null
    })(),
    isIncognito,
    mrr: mrrValue,
    revenue: isIncognito ? null : formatPersistedRevenue(row.revenue, mrrValue, Boolean(providerSlug)),
    currency: row.currency as string,
    category: selectedCat?.name ?? '',
    categorySlug: selectedCat?.slug ?? '',
    categories: cats,
    country: selectedCountry,
    provider: (providerSlug as SaasListItem['provider']) || null,
    views: row.views as number,
    publishedAt: row.published_at as string,
    description: (row.startup_type as string) || null,
  }
}

export interface SaasListPage {
  items: SaasListItem[]
  nextOffset: number
  exhausted: boolean
}

export async function fetchSaasListPage(params: ListQueryParams = {}): Promise<SaasListPage> {
  const { sort = 'mrr', category, country, countries, provider, q, limit, offset = 0, excludeIncognito = false, onlyWithRevenue = false } = params
  const column = SORT_COLUMN[sort]
  const nullsFirst = sort === 'mrr' ? false : false
  const pageSize = normalizePageSize(limit)
  const pageOffset = normalizeOffset(offset)

  const selectQuery = `
    id, name, slug, logo_url, website_url, founder_name, startup_type,
    founder:founders!saas_entries_founder_id_fkey ( avatar_url ),
    is_incognito, mrr, revenue, currency, views, published_at,
    categories!saas_categories${category ? '!inner' : ''} ( name, slug ),
    countries!saas_countries${country || countries?.length ? '!inner' : ''} ( name, slug, flag, iso_code ),
    payment_providers${provider ? '!inner' : ''} ( name, slug )
  `

  let query = supabase
    .from('saas_entries')
    .select(selectQuery)
    .eq('status', 'published')
    .order(column, { ascending: false, nullsFirst })
    .order('id', { ascending: true })
    .range(pageOffset, pageOffset + pageSize - 1)

  if (category) query = query.eq('categories.slug', category)
  if (country) query = query.eq('countries.slug', country)
  if (countries?.length) query = query.in('countries.slug', countries)
  if (provider) query = query.eq('payment_providers.slug', provider)
  if (excludeIncognito) query = query.not('is_incognito', 'is', true)
  if (onlyWithRevenue) query = query.gt('revenue', 0)
  const term = sanitizeSearchTerm(q)
  if (term) {
    query = query.or(`name.ilike.%${term}%,founder_name.ilike.%${term}%`)
  }

  const { data, error } = await query
  if (error) throw createError({ statusCode: 500, message: 'Ranking no disponible' })
  let rawData = (data ?? []) as any[]
  // Filas devueltas por la BD antes de los filtros en JS: son las que avanzan el offset.
  const dbRowCount = rawData.length

  if (excludeIncognito) {
    rawData = rawData.filter(row => row.is_incognito !== true && row.is_incognito !== 'true')
  }

  const items = rawData.map((row) => {
    const item = mapRow(row as unknown as Record<string, unknown>, category)
    if (Number(row.mrr) > 0 && Number(row.revenue) === Number(row.mrr) * 12) {
      // This exact value is the legacy MRR × 12 estimate, not verified charges.
      item.revenue = null
    }

    return item
  }).filter(item => !onlyWithRevenue || parseFormattedRevenue(item.revenue, item.mrr) > 0)

  if (sort === 'mrr') {
    items.sort((a, b) => {
      if (a.mrr === null && b.mrr === null) return (b.views ?? 0) - (a.views ?? 0) || a.id.localeCompare(b.id)
      if (a.mrr === null) return 1
      if (b.mrr === null) return -1
      const revenueDiff = parseFormattedRevenue(b.revenue, b.mrr) - parseFormattedRevenue(a.revenue, a.mrr)
      if (revenueDiff !== 0) return revenueDiff
      const providerDiff = Number(Boolean(b.provider)) - Number(Boolean(a.provider))
      if (providerDiff !== 0) return providerDiff
      return (b.views ?? 0) - (a.views ?? 0) || a.id.localeCompare(b.id)
    })

  }

  return {
    items,
    nextOffset: pageOffset + dbRowCount,
    exhausted: dbRowCount < pageSize,
  }
}

export type RankingPhase = 'revenue' | 'views'

export interface RankingPage {
  items: SaasListItem[]
  phase: RankingPhase
  nextOffset: number
  exhausted: boolean
}

const RANKING_SELECT = `
    id, name, slug, logo_url, website_url, founder_name, startup_type,
    founder:founders!saas_entries_founder_id_fkey ( avatar_url ),
    is_incognito, mrr, revenue, currency, views, published_at,
    categories!saas_categories ( name, slug ),
    countries!saas_countries ( name, slug, flag, iso_code ),
    payment_providers ( name, slug )
  `

// Valor legacy: MRR × 12 es una estimación, no cargos verificados.
function isLegacyRevenue(row: any): boolean {
  if (row.mrr === null || row.mrr === undefined) return false
  const mrr = Number(row.mrr)
  return mrr > 0 && Number(row.revenue) === mrr * 12
}

function hasPositiveRevenue(row: any): boolean {
  return Number(row.revenue) > 0
}

// Fase revenue: revenue > 0 (las legacy se descartan en JS). Fase views: el resto,
// incluidas las legacy. PostgREST no puede comparar revenue con mrr*12, así que la
// fase views trae también filas con mrr > 0 que tengan revenue > 0 y se descartan en JS.
function buildRankingQuery(phase: RankingPhase, offset: number, limit: number) {
  let query = supabase
    .from('saas_entries')
    .select(RANKING_SELECT)
    .eq('status', 'published')
    .not('is_incognito', 'is', true)

  query = phase === 'revenue'
    ? query.gt('revenue', 0).order('revenue', { ascending: false }).order('id', { ascending: true })
    : query.or('revenue.is.null,revenue.lte.0,mrr.gt.0').order('views', { ascending: false }).order('id', { ascending: true })

  return query.range(offset, offset + limit - 1)
}

function mapRankingRow(row: any): SaasListItem {
  const item = mapRow(row as Record<string, unknown>)
  if (isLegacyRevenue(row)) item.revenue = null
  return item
}

// Una petición por bloque (salvo cuando el bloque cruza de fase: entonces, dos).
// El cursor es (phase, offset) con offsets de BD, así que no se pierde ni duplica nada aunque se descarten filas en JS.
export async function fetchRankingPage({ phase = 'revenue', offset = 0, limit }: {
  phase?: RankingPhase
  offset?: number
  limit?: number
}): Promise<RankingPage> {
  const pageSize = normalizePageSize(limit)
  const pageOffset = normalizeOffset(offset)

  if (phase === 'revenue') {
    const { data, error } = await buildRankingQuery('revenue', pageOffset, pageSize)
    if (error) throw createError({ statusCode: 500, message: 'Ranking no disponible' })
    const rows = (data ?? []) as any[]
    const items = rows.filter(row => !isLegacyRevenue(row)).map(mapRankingRow)

    if (rows.length === pageSize) {
      return { items, phase: 'revenue', nextOffset: pageOffset + rows.length, exhausted: false }
    }

    // La fase revenue ya no tiene filas desde este offset: completa el bloque con la fase views desde 0.
    const remaining = pageSize - rows.length
    const { data: viewData, error: viewError } = await buildRankingQuery('views', 0, remaining)
    if (viewError) throw createError({ statusCode: 500, message: 'Ranking no disponible' })
    const viewRows = (viewData ?? []) as any[]
    const viewItems = viewRows
      .filter(row => !hasPositiveRevenue(row) || isLegacyRevenue(row))
      .map(mapRankingRow)

    return {
      items: [...items, ...viewItems],
      phase: 'views',
      nextOffset: viewRows.length,
      exhausted: viewRows.length < remaining,
    }
  }

  const { data, error } = await buildRankingQuery('views', pageOffset, pageSize)
  if (error) throw createError({ statusCode: 500, message: 'Ranking no disponible' })
  const rows = (data ?? []) as any[]
  const items = rows
    .filter(row => !hasPositiveRevenue(row) || isLegacyRevenue(row))
    .map(mapRankingRow)

  return {
    items,
    phase: 'views',
    nextOffset: pageOffset + rows.length,
    exhausted: rows.length < pageSize,
  }
}

export async function fetchSaasList(params: ListQueryParams = {}): Promise<SaasListItem[]> {
  return (await fetchSaasListPage(params)).items
}
