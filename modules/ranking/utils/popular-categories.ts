export const POPULAR_CATEGORIES_DEFAULT_LIMIT = 8
export const POPULAR_CATEGORIES_MAX_LIMIT = 20

export interface PopularCategory {
  slug: string
  name: string
  views: number
  startups: number
}

interface CategoryRef {
  name: string
  slug: string
}

export interface PopularCategoryRow {
  views: number | string | null
  categories: CategoryRef | CategoryRef[] | null
}

export function normalizePopularLimit(value: unknown): number {
  const limit = Number(value)
  if (!Number.isInteger(limit) || limit < 1) return POPULAR_CATEGORIES_DEFAULT_LIMIT
  return Math.min(limit, POPULAR_CATEGORIES_MAX_LIMIT)
}

export function aggregatePopularCategories(rows: PopularCategoryRow[], limit = POPULAR_CATEGORIES_DEFAULT_LIMIT): PopularCategory[] {
  const totals = new Map<string, PopularCategory>()

  for (const row of rows) {
    const views = Math.max(0, Number(row.views) || 0)
    const refs = Array.isArray(row.categories) ? row.categories : row.categories ? [row.categories] : []
    const seen = new Set<string>()

    for (const ref of refs) {
      if (!ref?.slug || seen.has(ref.slug)) continue
      seen.add(ref.slug)
      const total = totals.get(ref.slug) ?? { slug: ref.slug, name: ref.name, views: 0, startups: 0 }
      total.views += views
      total.startups += 1
      totals.set(ref.slug, total)
    }
  }

  return [...totals.values()]
    .sort((a, b) => b.views - a.views || b.startups - a.startups || a.name.localeCompare(b.name, 'es'))
    .slice(0, normalizePopularLimit(limit))
}
