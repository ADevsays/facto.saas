import { supabase } from '~/server/lib/supabase'

// Datos públicos compartidos por sitemap, llms.txt y resúmenes de categoría/país.
// Mismas reglas que el ranking: publicado, no incógnito y con fecha de publicación.
// El MRR solo cuenta cuando es mayor que 0 (verificado).

export interface SeoFacet { name: string, slug: string }

export interface SeoSaasRow {
  id: string
  name: string | null
  slug: string | null
  websiteUrl: string | null
  mrr: number | null
  publishedAt: string | null
  categories: SeoFacet[]
  countries: SeoFacet[]
}

export async function fetchPublishedSaasForSeo(): Promise<SeoSaasRow[]> {
  const PAGE_SIZE = 1000
  const raw: any[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('saas_entries')
      .select(`
        id, name, slug, website_url, mrr, published_at,
        categories!saas_categories ( name, slug ),
        countries!saas_countries ( name, slug )
      `)
      .eq('status', 'published')
      .not('is_incognito', 'is', true)
      .not('published_at', 'is', null)
      .order('published_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)

    if (error) throw error
    const chunk = data ?? []
    raw.push(...chunk)
    if (chunk.length < PAGE_SIZE) break
  }

  return raw
    .filter(row => row.slug)
    .map(row => ({
      id: row.id,
      name: row.name ?? null,
      slug: row.slug,
      websiteUrl: row.website_url ?? null,
      mrr: row.mrr !== null && row.mrr !== undefined && Number(row.mrr) > 0 ? Number(row.mrr) : null,
      publishedAt: row.published_at ?? null,
      categories: (row.categories ?? []).filter((c: any) => c?.slug),
      countries: (row.countries ?? []).filter((c: any) => c?.slug)
    }))
}

export interface SeoListingSummary {
  count: number
  verifiedCount: number
  totalMrr: number
  medianMrr: number | null
  leader: { name: string, slug: string, mrr: number } | null
  // Orden de la lista: MRR verificado descendente y después el resto por fecha.
  items: { name: string, slug: string, mrr: number | null }[]
}

export function summarizeRows(rows: SeoSaasRow[]): SeoListingSummary {
  const ordered = [...rows].sort((a, b) => {
    if ((a.mrr ?? -1) !== (b.mrr ?? -1)) return (b.mrr ?? -1) - (a.mrr ?? -1)
    return String(b.publishedAt ?? '').localeCompare(String(a.publishedAt ?? ''))
  })
  const verified = ordered.filter(r => r.mrr !== null).map(r => r.mrr as number).sort((a, b) => a - b)
  const totalMrr = verified.reduce((sum, v) => sum + v, 0)
  const medianMrr = verified.length
    ? (verified.length % 2 ? verified[(verified.length - 1) / 2] : (verified[verified.length / 2 - 1] + verified[verified.length / 2]) / 2)
    : null
  const leaderRow = ordered.find(r => r.mrr !== null) ?? null

  return {
    count: rows.length,
    verifiedCount: verified.length,
    totalMrr,
    medianMrr,
    leader: leaderRow ? { name: leaderRow.name || leaderRow.slug || '', slug: leaderRow.slug || '', mrr: leaderRow.mrr as number } : null,
    items: ordered.map(r => ({ name: r.name || r.slug || '', slug: r.slug || '', mrr: r.mrr }))
  }
}

// Agrupa las filas por categoría o país: devuelve slug, nombre y filas de cada uno.
export function groupByFacet(rows: SeoSaasRow[], key: 'categories' | 'countries') {
  const map = new Map<string, { name: string, slug: string, rows: SeoSaasRow[] }>()
  for (const row of rows) {
    for (const facet of row[key]) {
      const entry = map.get(facet.slug) ?? { name: facet.name, slug: facet.slug, rows: [] }
      entry.rows.push(row)
      map.set(facet.slug, entry)
    }
  }
  return map
}
