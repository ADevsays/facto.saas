import { supabase } from '~/server/lib/supabase'

export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    'CDN-Cache-Control': 'max-age=3600, stale-while-revalidate=86400',
    'Vercel-CDN-Cache-Control': 's-maxage=3600, stale-while-revalidate=86400'
  })

  // Conteo de startups por país: publicadas y no incógnito (spec: el incógnito no cuenta por país).
  // saas_countries no tiene id: su PK es (saas_id, country_id), así que ese es el orden estable.
  const PAGE_SIZE = 1000
  async function fetchSaasCountryPages() {
    const rows: { country_id: number | null }[] = []
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await supabase
        .from('saas_countries')
        .select('saas_id, country_id, saas_entries!inner(status, is_incognito)')
        .eq('saas_entries.status', 'published')
        .not('saas_entries.is_incognito', 'is', true)
        .order('saas_id', { ascending: true })
        .order('country_id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1)
      if (error) throw createError({ statusCode: 500, message: 'Países no disponibles' })
      const page = data ?? []
      rows.push(...page)
      if (page.length < PAGE_SIZE) break
    }
    return rows
  }

  const [countriesRes, saasCountryRows] = await Promise.all([
    supabase
      .from('countries')
      .select('id, name, slug, flag, iso_code'),
    fetchSaasCountryPages()
  ])

  if (countriesRes.error) {
    throw createError({ statusCode: 500, message: 'Países no disponibles' })
  }

  const countMap: Record<number, number> = {}
  for (const sc of saasCountryRows) {
    if (sc.country_id) {
      countMap[sc.country_id] = (countMap[sc.country_id] || 0) + 1
    }
  }

  const list = (countriesRes.data || []).map((c: any) => ({
    ...c,
    startupsCount: countMap[c.id] || 0
  }))

  list.sort((a, b) => {
    if (a.slug === 'global') return -1
    if (b.slug === 'global') return 1

    const aHas = (a.startupsCount || 0) > 0
    const bHas = (b.startupsCount || 0) > 0

    if (aHas && !bHas) return -1
    if (!aHas && bHas) return 1

    if (aHas && bHas && b.startupsCount !== a.startupsCount) {
      return b.startupsCount - a.startupsCount
    }

    return a.name.localeCompare(b.name)
  })

  return list
})
