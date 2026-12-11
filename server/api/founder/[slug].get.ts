import { supabase } from '~/server/lib/supabase'
import { slugify } from '~/utils/slugify'
import { escapeLikePattern } from '~/modules/add-saas/server/utils/founder-guards'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const FOUNDER_COLUMNS = 'id, name, avatar_url, bio, country_slug, twitter_url, linkedin_url, instagram_url'
const STARTUP_COLUMNS =
  'id, name, slug, logo_url, website_url, startup_type, is_incognito, mrr, revenue, currency, views, published_at,' +
  'categories!saas_categories ( name, slug ),' +
  'countries!saas_countries ( name, slug, flag, iso_code ),' +
  'payment_providers ( slug )'

type FounderRow = { id: string | null; name: string | null }

/** Startups publicadas del fundador: por founder_id si tiene cuenta; por nombre literal solo si no la tiene. */
async function fetchPublishedStartups(founder: FounderRow): Promise<any[]> {
  const queries: PromiseLike<{ data: any[] | null; error: any }>[] = []

  if (founder.id) {
    queries.push(
      supabase.from('saas_entries').select(STARTUP_COLUMNS).eq('status', 'published').eq('founder_id', founder.id)
    )
  }
  // El nombre es texto libre: solo se usa para fundadores sin cuenta (legado), y solo con startups sin founder_id,
  // para que nadie pueda colgar su startup en el perfil de un fundador registrado escribiendo su nombre.
  if (!founder.id && founder.name) {
    queries.push(
      supabase.from('saas_entries').select(STARTUP_COLUMNS).eq('status', 'published').is('founder_id', null).ilike('founder_name', escapeLikePattern(founder.name))
    )
  }

  const results = await Promise.all(queries)
  const seen = new Set<string>()
  const rows: any[] = []
  for (const result of results) {
    for (const row of result.data || []) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      rows.push(row)
    }
  }

  const mrrOf = (row: any): number | null => (row.mrr === null || row.mrr === undefined ? null : Number(row.mrr))
  return rows.sort((a, b) => {
    const x = mrrOf(a)
    const y = mrrOf(b)
    if (x === y) return 0
    if (x === null) return 1
    if (y === null) return -1
    return y - x
  })
}

export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug')
  const fromQuery = getQuery(event).from
  const fromSlug = typeof fromQuery === 'string' ? fromQuery.trim() : ''

  if (!slug) {
    throw createError({ statusCode: 400, message: 'Founder identifier required' })
  }

  let decodedSlug: string
  try {
    decodedSlug = decodeURIComponent(slug).slice(0, 200)
  } catch {
    throw createError({ statusCode: 400, message: 'Identificador de fundador inválido' })
  }

  const normalizedSlug = slugify(decodedSlug)
  const words = decodedSlug.replace(/-/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) {
    throw createError({ statusCode: 404, message: 'Founder not found' })
  }
  const wildcardPattern = '%' + words.map(escapeLikePattern).join('%') + '%'
  const isUuid = UUID_PATTERN.test(decodedSlug)

  let founder: any = null

  if (fromSlug) {
    try {
      const { data: fromEntry } = await supabase
        .from('saas_entries')
        .select('founder_name, founder_id, founder:founders!saas_entries_founder_id_fkey ( id, name, avatar_url, bio, country_slug, twitter_url, linkedin_url, instagram_url )')
        .eq('slug', fromSlug)
        .eq('status', 'published')
        .limit(1)
        .maybeSingle()

      if (fromEntry) {
        const relFounder = Array.isArray(fromEntry.founder) ? fromEntry.founder[0] : fromEntry.founder
        if (relFounder && (!normalizedSlug || slugify(relFounder.name) === normalizedSlug || slugify(fromEntry.founder_name || '') === normalizedSlug)) {
          founder = relFounder
        } else if (fromEntry.founder_name && (!normalizedSlug || slugify(fromEntry.founder_name) === normalizedSlug)) {
          founder = {
            id: fromEntry.founder_id || null,
            name: fromEntry.founder_name,
            avatar_url: null,
            bio: null,
            country_slug: null,
            twitter_url: null,
            linkedin_url: null,
            instagram_url: null
          }
        }
      }
    } catch {}
  }

  if (!founder) {
    try {
      let rows: any[] | null = null

      if (isUuid) {
        const { data } = await supabase.from('founders').select(FOUNDER_COLUMNS).eq('id', decodedSlug).limit(5)
        rows = data
      } else {
        const { data } = await supabase.from('founders').select(FOUNDER_COLUMNS).ilike('name', wildcardPattern).limit(5)
        rows = data
      }
      // Solo coincidencia exacta del slug (o el UUID exacto); nunca la primera coincidencia parcial.
      founder = isUuid
        ? (rows?.[0] || null)
        : (rows?.find((row: any) => slugify(row.name) === normalizedSlug) || null)

      if (!founder && !isUuid) {
        const { data: allFounders } = await supabase
          .from('founders')
          .select(FOUNDER_COLUMNS)
        founder = allFounders?.find((row: any) => slugify(row.name) === normalizedSlug) || null
      }
    } catch {}
  }

  if (!founder) {
    const { data: saasFounderRows } = await supabase
      .from('saas_entries')
      .select('founder_name, founder_id')
      .eq('status', 'published')
      .ilike('founder_name', wildcardPattern)
      .limit(5)

    let matchedSaasFounder = saasFounderRows?.find((row: any) => slugify(row.founder_name || '') === normalizedSlug)

    if (!matchedSaasFounder) {
      const { data: allSaasFounders } = await supabase
        .from('saas_entries')
        .select('founder_name, founder_id')
        .eq('status', 'published')
        .not('founder_name', 'is', null)
      matchedSaasFounder = allSaasFounders?.find((row: any) => slugify(row.founder_name || '') === normalizedSlug)
    }

    if (matchedSaasFounder?.founder_name) {
      if (matchedSaasFounder.founder_id) {
        const { data: linkedFounder } = await supabase
          .from('founders')
          .select(FOUNDER_COLUMNS)
          .eq('id', matchedSaasFounder.founder_id)
          .maybeSingle()
        if (linkedFounder) {
          founder = linkedFounder
        }
      }
      if (!founder) {
        founder = {
          id: matchedSaasFounder.founder_id || null,
          name: matchedSaasFounder.founder_name,
          avatar_url: null,
          bio: null,
          country_slug: null,
          twitter_url: null,
          linkedin_url: null,
          instagram_url: null
        }
      }
    }
  }

  if (!founder) {
    throw createError({ statusCode: 404, message: 'Founder not found' })
  }

  const saasList = await fetchPublishedStartups(founder)

  let totalRevenue = 0
  let hasAnyPublicRevenue = false

  const startups = saasList.map((s: any) => {
    const isIncognito = Boolean(s.is_incognito)
    const mrrVal = s.mrr !== null && s.mrr !== undefined ? Number(s.mrr) : null
    const revenueVal = s.revenue !== null && s.revenue !== undefined && Number.isFinite(Number(s.revenue))
      ? Number(s.revenue)
      : null

    const providerRelation = s.payment_providers as { slug?: string } | { slug?: string }[] | null
    const hasProvider = Boolean(Array.isArray(providerRelation) ? providerRelation[0]?.slug : providerRelation?.slug)
    let formattedRevenue: string | null = null
    if (revenueVal !== null && !isIncognito && hasProvider) {
      if (revenueVal >= 1000000) formattedRevenue = `$${(revenueVal / 1000000).toFixed(1)}M`.replace('.0', '')
      else if (revenueVal >= 1000) formattedRevenue = `$${(revenueVal / 1000).toFixed(1).replace('.0', '')}K`
      else formattedRevenue = `$${Math.round(revenueVal)}`

      totalRevenue += revenueVal
      hasAnyPublicRevenue = true
    }

    const categories = s.saas_categories || s.categories || []

    return {
      id: s.id,
      name: isIncognito ? 'Startup incógnita' : s.name,
      slug: s.slug,
      logoUrl: isIncognito ? null : s.logo_url,
      websiteUrl: isIncognito ? null : s.website_url,
      description: s.startup_type,
      startupType: s.startup_type,
      isIncognito,
      mrr: isIncognito ? null : mrrVal,
      revenue: isIncognito || !hasProvider ? null : formattedRevenue,
      numericRevenue: isIncognito ? null : revenueVal,
      currency: s.currency || 'USD',
      category: categories[0]?.name ?? 'Software',
      categorySlug: categories[0]?.slug ?? 'software',
      categories,
      country: s.saas_countries?.[0] ?? s.countries?.[0] ?? null,
      views: isIncognito ? null : (s.views || 0),
      publishedAt: s.published_at,
      provider: (Array.isArray(providerRelation) ? providerRelation[0]?.slug : providerRelation?.slug) || null
    }
  })

  let totalRevenueFormatted = '—'
  if (hasAnyPublicRevenue) {
    if (totalRevenue >= 1000000) totalRevenueFormatted = `$${(totalRevenue / 1000000).toFixed(1)}M`.replace('.0', '')
    else if (totalRevenue >= 1000) totalRevenueFormatted = `$${(totalRevenue / 1000).toFixed(1).replace('.0', '')}K`
    else totalRevenueFormatted = `$${Math.round(totalRevenue)}`
  }

  return {
    founder: {
      id: founder.id,
      name: founder.name,
      avatarUrl: founder.avatar_url,
      bio: founder.bio,
      countrySlug: founder.country_slug,
      socials: {
        twitterUrl: founder.twitter_url,
        linkedinUrl: founder.linkedin_url,
        instagramUrl: founder.instagram_url
      }
    },
    totalRevenue,
    totalRevenueFormatted,
    hasPublicRevenue: hasAnyPublicRevenue,
    startupsCount: startups.length,
    startups
  }
})
