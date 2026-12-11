// Agregaciones puras de las tarjetas "Mundial" y "Estadísticas" del riel derecho.
// Mismas reglas que /saas/pais (leaderboard) y /stats, para que la tarjeta y la vista
// enlazada coincidan.

export const RAIL_COUNTRIES_DEFAULT_LIMIT = 5
export const RAIL_COUNTRIES_MAX_LIMIT = 5

const COUNTRY_ISO_MAP: Record<string, string> = {
  colombia: 'co', espana: 'es', spain: 'es', mexico: 'mx', argentina: 'ar', chile: 'cl', peru: 'pe',
  estados_unidos: 'us', united_states: 'us', 'united-states': 'us', uruguay: 'uy', venezuela: 've',
  ecuador: 'ec', bolivia: 'bo', paraguay: 'py', guatemala: 'gt', costa_rica: 'cr', panama: 'pa',
  dominican_republic: 'do', republica_dominicana: 'do', brazil: 'br', brasil: 'br', cuba: 'cu',
  'el-salvador': 'sv', 'puerto-rico': 'pr', honduras: 'hn', nicaragua: 'ni'
}

interface CountryRef { name: string, slug: string, flag?: string | null, iso_code?: string | null }

export interface RailEntryRow {
  revenue: number | string | null
  mrr?: number | string | null
  is_incognito?: boolean | null
  payment_providers?: { slug?: string | null } | { slug?: string | null }[] | null
  countries?: CountryRef | CountryRef[] | null
}

export interface RailCountry {
  slug: string
  name: string
  flag: string
  isoCode: string
  totalRevenue: number
  startupsCount: number
}

export interface RailStats {
  totalRevenue: number
  startups: number
  viewsWeek: number
  huntLaunchesWeek: number | null
}

export interface RailOverview {
  countries: RailCountry[]
  stats: RailStats
}

export function normalizeRailCountriesLimit(value: unknown): number {
  const limit = Number(value)
  if (!Number.isInteger(limit) || limit < 3) return RAIL_COUNTRIES_DEFAULT_LIMIT
  return Math.min(limit, RAIL_COUNTRIES_MAX_LIMIT)
}

function providerOf(row: RailEntryRow): string | null {
  const rel = row.payment_providers
  return (Array.isArray(rel) ? rel[0]?.slug : rel?.slug) || null
}

/**
 * Ranking mundialista: facturación por país (primer país de la startup, sin "global").
 * Excluye startups incógnito. Solo suma `revenue` de startups con proveedor conectado
 * (revenue ≥ 0); todas cuentan en `startupsCount`. Orden: facturación DESC, startups DESC, slug.
 */
export function aggregateCountryRevenue(rows: RailEntryRow[], limit = RAIL_COUNTRIES_DEFAULT_LIMIT): RailCountry[] {
  const countries = new Map<string, RailCountry>()
  for (const row of rows) {
    if (row.is_incognito === true) continue
    const country = Array.isArray(row.countries) ? row.countries[0] : row.countries
    if (!country?.slug || country.slug === 'global') continue
    const current = countries.get(country.slug) ?? {
      slug: country.slug,
      name: country.name,
      flag: country.flag || '',
      isoCode: (country.iso_code || COUNTRY_ISO_MAP[country.slug] || '').toLowerCase(),
      totalRevenue: 0,
      startupsCount: 0
    }
    const revenue = Number(row.revenue)
    if (providerOf(row) && row.revenue !== null && Number.isFinite(revenue) && revenue >= 0) current.totalRevenue += revenue
    current.startupsCount += 1
    countries.set(country.slug, current)
  }
  return [...countries.values()]
    .sort((a, b) => b.totalRevenue - a.totalRevenue || b.startupsCount - a.startupsCount || a.slug.localeCompare(b.slug))
    .slice(0, Math.max(0, limit))
}

/**
 * Métricas globales como en /stats: facturación verificada = suma de `revenue` redondeado
 * de startups publicadas con MRR > 0 o revenue > 0; startups = todas las publicadas
 * (incógnito incluidas, como el KPI de /stats, ya que solo se muestran totales).
 * Visitas de la semana = suma de `daily_views` de los 7 días que terminan hoy.
 */
export function summarizeRailStats(
  rows: RailEntryRow[],
  dailyViews: Map<string, number> | Record<string, number>,
  today: string,
  huntLaunchesWeek: number | null
): RailStats {
  let totalRevenue = 0
  for (const row of rows) {
    const mrr = Number(row.mrr)
    const revenue = row.revenue === null || row.revenue === undefined || !Number.isFinite(Number(row.revenue)) ? 0 : Math.round(Number(row.revenue))
    const verified = (row.mrr !== null && row.mrr !== undefined && Number.isFinite(mrr) && mrr > 0) || revenue > 0
    if (verified && revenue > 0) totalRevenue += revenue
  }
  const map = dailyViews instanceof Map ? dailyViews : new Map(Object.entries(dailyViews))
  let viewsWeek = 0
  for (const day of lastDays(today, 7)) {
    const v = Number(map.get(day))
    if (Number.isFinite(v) && v > 0) viewsWeek += v
  }
  return { totalRevenue, startups: rows.length, viewsWeek, huntLaunchesWeek }
}

export function lastDays(today: string, count: number): string[] {
  const base = new Date(`${today}T12:00:00Z`)
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(base)
    d.setUTCDate(d.getUTCDate() - i)
    return d.toISOString().slice(0, 10)
  })
}

/** Nombre del país en el idioma activo a partir del ISO; si no se puede, el nombre guardado. */
export function localizeCountryName(isoCode: string, fallback: string, locale: string): string {
  if (!/^[a-z]{2}$/i.test(isoCode)) return fallback
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(isoCode.toUpperCase()) || fallback
  } catch {
    return fallback
  }
}

/** Importe compacto en USD: $950, $12.4K, $1.2M. */
export function formatCompactUsd(value: number): string {
  const n = Math.max(0, Math.round(Number(value) || 0))
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return `$${n}`
}
