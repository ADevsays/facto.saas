import { supabase } from '~/server/lib/supabase'
import { checkAndNotifyAchievement } from '~/modules/achievements/server/services/achievements'
import { getMilestoneBadgeUrl } from '~/modules/achievements/server/const/thresholds'
import { isViewTrackingEnabled, recordDailyView } from '~/server/lib/dailyViews'
import { shouldCountProfileView } from '~/server/lib/profileViewRequest'
import { fetchCachedFinancialSummaries } from '~/server/utils/saas-financials'
import { getPublicLogoUrl } from '~/server/utils/public-logo'
import { isHuntEnabled } from '~/modules/hunt/const/config'
import { getFounderSessionEmail } from '~/modules/add-saas/server/utils/founder-guards'
import { getHuntActor } from '~/modules/hunt/server/services/actor.service'
import { isMissingColumn, withoutLongDescription } from '~/modules/hunt/server/utils/schema-compat'
 
export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    'Cache-Control': 'private, no-store, max-age=0',
    'CDN-Cache-Control': 'no-store',
    'Vercel-CDN-Cache-Control': 'no-store'
  })

  const slug = getRouterParam(event, 'slug')
  const seoOnly = getQuery(event).seo === '1'
  const userAgent = getHeader(event, 'user-agent')
  const founderToken = getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token')
  const ownerEmail = await getFounderSessionEmail(founderToken)
  const visibleStatuses = ownerEmail ? ['published', 'pending_review', 'hidden'] : ['published']
  const countView = isViewTrackingEnabled() && Boolean(userAgent?.trim()) && shouldCountProfileView({
    'user-agent': getHeader(event, 'user-agent'),
    purpose: getHeader(event, 'purpose'),
    'sec-purpose': getHeader(event, 'sec-purpose'),
    'x-purpose': getHeader(event, 'x-purpose')
  }, seoOnly)
  if (!slug) {
    throw createError({ statusCode: 400, message: 'Slug is required' })
  }
 
    let dbEntry: any = null
    let dbError: any = null

    // Intento 1: Traer columnas completas incluyendo Showcase Bento
    const fullRes = await supabase
      .from('saas_entries')
      .select(`
        id, name, slug, logo_url, website_url, founder_name, founder_id, founder_email, status, startup_type, is_incognito, mrr, revenue, currency, views, published_at,
        value_proposition, problem_solved, tech_stack, acquisition_channels, facto_message, faq, github_repo,
        categories!saas_categories ( name, slug ),
        countries!saas_countries ( name, slug, flag, iso_code ),
        payment_providers ( slug ),
        founder:founders!saas_entries_founder_id_fkey ( avatar_url, bio, twitter_url, linkedin_url, instagram_url ),
        saas_achievements ( achievement_type, unlocked_at )
      `)
      .eq('slug', slug)
      .in('status', visibleStatuses)
      .order('published_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (fullRes.error && fullRes.error.code === '42703') {
      // Deployments without Showcase fields use the compatible projection.
      const showcaseFallbackRes = await supabase
        .from('saas_entries')
        .select(`
          id, name, slug, logo_url, website_url, founder_name, founder_id, founder_email, status, startup_type, is_incognito, mrr, revenue, currency, views, published_at,
          value_proposition, problem_solved, tech_stack, acquisition_channels, facto_message, faq, github_repo,
          categories!saas_categories ( name, slug ),
          countries!saas_countries ( name, slug, flag, iso_code ),
          payment_providers ( slug ),
          founder:founders!saas_entries_founder_id_fkey ( avatar_url, bio, twitter_url, linkedin_url, instagram_url ),
          saas_achievements ( achievement_type, unlocked_at )
        `)
        .eq('slug', slug)
        .in('status', visibleStatuses)
        .order('published_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (showcaseFallbackRes.error?.code === '42703') {
        // Only deployments that also lack the Showcase migration use this
        // legacy projection.
        const legacyFallbackRes = await supabase
          .from('saas_entries')
          .select(`
            id, name, slug, logo_url, website_url, founder_name, founder_id, founder_email, status, startup_type, is_incognito, mrr, revenue, currency, views, published_at,
            categories!saas_categories ( name, slug ),
            countries!saas_countries ( name, slug, flag, iso_code ),
            payment_providers ( slug ),
            founder:founders!saas_entries_founder_id_fkey ( avatar_url, bio, twitter_url, linkedin_url, instagram_url ),
            saas_achievements ( achievement_type, unlocked_at )
          `)
          .eq('slug', slug)
          .in('status', visibleStatuses)
          .order('published_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        dbEntry = legacyFallbackRes.data
        dbError = legacyFallbackRes.error
      } else {
        dbEntry = showcaseFallbackRes.data
        dbError = showcaseFallbackRes.error
      }
    } else {
      dbEntry = fullRes.data
      dbError = fullRes.error
    }

    if (dbError) {
      console.error('[slug.get.ts] Database error:', dbError)
    }
 
  if (dbEntry) {
    const isOwner = Boolean(ownerEmail && dbEntry.founder_email && String(dbEntry.founder_email).trim().toLowerCase() === ownerEmail)
    if (dbEntry.status !== 'published' && !isOwner) {
      throw createError({ statusCode: 404, message: 'SaaS not found' })
    }

    let nextViews = Number(dbEntry.views) || 0
    if (countView && dbEntry.status === 'published') {
      const { data: updatedViews, error: viewsError } = await supabase
        .rpc('increment_saas_entry_views', { p_saas_id: dbEntry.id })

      if (!viewsError && updatedViews !== null && Number.isFinite(Number(updatedViews))) {
        nextViews = Number(updatedViews)
      }

      if (nextViews > (Number(dbEntry.views) || 0)) {
        recordDailyView().catch(() => {})

        const referer = getHeader(event, 'referer') || ''
        const isEn = referer.includes('/en/') || (getHeader(event, 'accept-language')?.toLowerCase().startsWith('en') ?? false)
        const lang: 'es' | 'en' = isEn ? 'en' : 'es'

        checkAndNotifyAchievement({
          saasId: dbEntry.id,
          saasName: dbEntry.name || 'Tu SaaS',
          saasLogoUrl: dbEntry.logo_url,
          founderEmail: dbEntry.founder_email,
          saasSlug: slug,
          currentViews: nextViews,
          lang
        })
      }
    }
 
    const providerSlug = (dbEntry.payment_providers as any)?.slug
    const hasConnectedProvider = Boolean(providerSlug)
    let mrrVal = dbEntry.mrr !== null ? Number(dbEntry.mrr) : null
    let persistedRevenue = dbEntry.revenue !== null && dbEntry.revenue !== undefined
      ? Number(dbEntry.revenue)
      : null

    // Older entries may still have their financial source of truth only in the
    // cached provider history. Read that cache as a server-side fallback, but
    // keep the history itself out of the initial profile payload. The dedicated
    // history endpoint remains responsible for refreshing stale provider data.
    const hasEstimatedRevenue = mrrVal !== null && mrrVal > 0 && persistedRevenue === mrrVal * 12
    if (mrrVal === null || mrrVal <= 0 || persistedRevenue === null || persistedRevenue <= 0 || hasEstimatedRevenue) {
      const cachedFinancials = await fetchCachedFinancialSummaries([dbEntry.id])
      const summary = cachedFinancials.get(dbEntry.id)
      if (summary) {
        if ((mrrVal === null || mrrVal <= 0) && summary.mrr !== null && summary.mrr > 0) {
          mrrVal = summary.mrr
        }
        if ((persistedRevenue === null || persistedRevenue <= 0) && summary.revenue !== null && summary.revenue > 0) {
          persistedRevenue = summary.revenue
        }
        if (hasEstimatedRevenue) {
          persistedRevenue = summary.revenue !== null && summary.revenue > 0 ? summary.revenue : null
        }
      } else if (hasEstimatedRevenue) {
        persistedRevenue = null
      }
    }

    const revenueValue = persistedRevenue !== null && Number.isFinite(persistedRevenue)
      && persistedRevenue >= 0 && hasConnectedProvider
      ? persistedRevenue
      : null
    let allTimeRev: string | null = null
    if (revenueValue !== null) {
      if (revenueValue >= 1_000_000) allTimeRev = `$${(revenueValue / 1_000_000).toFixed(1)}M`.replace('.0', '')
      else if (revenueValue >= 1_000) allTimeRev = `$${(revenueValue / 1_000).toFixed(1).replace('.0', '')}K`
      else allTimeRev = `$${Math.round(revenueValue)}`
    }

    const countryData = (dbEntry.countries as any[])?.[0] || null
    const isGlobal = !countryData || countryData.slug === 'global' || countryData.iso_code === 'un'
    const masked = (dbEntry.is_incognito === true || dbEntry.is_incognito === 'true') && !isOwner

    const result = {
      id: dbEntry.id,
      name: masked ? 'Startup incógnita' : dbEntry.name,
      slug: dbEntry.slug,
      logoUrl: masked ? null : getPublicLogoUrl(dbEntry.logo_url),
      websiteUrl: masked ? null : dbEntry.website_url,
      founderName: masked ? null : dbEntry.founder_name,
      founderId: masked ? null : dbEntry.founder_id,
      hasFounderEmail: !!dbEntry.founder_email,
      description: dbEntry.startup_type || `Detalle de ${dbEntry.name || 'SaaS'}.`,
      isIncognito: dbEntry.is_incognito === true || dbEntry.is_incognito === 'true',
      mrr: masked ? null : mrrVal,
      currency: dbEntry.currency,
      category: (dbEntry.categories as any[])?.[0]?.name ?? 'Software',
      categorySlug: (dbEntry.categories as any[])?.[0]?.slug ?? 'software',
      categories: dbEntry.categories || [],
      provider: providerSlug ?? null,
      views: masked ? null : nextViews,
      publishedAt: dbEntry.published_at,
      updatedAt: dbEntry.published_at,
      allTimeRevenue: masked ? null : allTimeRev,
      country: isGlobal ? 'Global' : (countryData?.name || 'Global'),
      countrySlug: isGlobal ? 'global' : (countryData?.slug || 'global'),
      countryFlag: isGlobal ? 'global' : (countryData?.iso_code || 'global'),
      history: null,
      founderSocials: null as { twitterUrl?: string; linkedinUrl?: string; instagramUrl?: string } | null,
      founderAvatar: null as string | null,
      founderBio: null as string | null,
      lastSyncedAt: null,
      valueProposition: dbEntry.value_proposition || null,
      problemSolved: dbEntry.problem_solved || null,
      techStack: Array.isArray(dbEntry.tech_stack) ? dbEntry.tech_stack : [],
      acquisitionChannels: Array.isArray(dbEntry.acquisition_channels) ? dbEntry.acquisition_channels : [],
      factoMessage: dbEntry.facto_message || null,
      faq: Array.isArray(dbEntry.faq) ? dbEntry.faq : [],
      githubRepo: dbEntry.github_repo || null,
      latestMilestone: null as number | null,
      latestMilestoneBadgeUrl: null as string | null,
      hunt: null as null | { entryId: string; tagline: string; score: number; upvotes: number; downvotes: number; viewerVote: -1 | 0 | 1; ratingAverage: number | null; ratingCount: number; commentsCount: number; hasDetails: boolean }
    }

    if (isHuntEnabled() && !result.isIncognito) {
      try {
        const huntColumns = 'id,tagline,long_description,vote_score,upvotes_count,downvotes_count,rating_average,rating_count,comments_count'
        let { data: huntEntry, error: huntError } = await supabase.from('hunt_entries').select(huntColumns).eq('saas_id', dbEntry.id).eq('status', 'published').maybeSingle()
        if (isMissingColumn(huntError)) ({ data: huntEntry, error: huntError } = await supabase.from('hunt_entries').select(withoutLongDescription(huntColumns)).eq('saas_id', dbEntry.id).eq('status', 'published').maybeSingle() as any)
        if (huntEntry) {
          const actorId = await getHuntActor(event)
          const { data: vote } = actorId
            ? await supabase.from('hunt_votes').select('value').eq('entry_id', huntEntry.id).eq('actor_id', actorId).maybeSingle()
            : { data: null }
          // Solo indica si habrá descripción detallada o capturas, para reservar la altura del bloque sin CLS.
          const { count: mediaCount } = await supabase.from('hunt_media').select('id', { count: 'exact', head: true }).eq('entry_id', huntEntry.id)
          result.hunt = {
            entryId: huntEntry.id, tagline: huntEntry.tagline, score: huntEntry.vote_score,
            upvotes: huntEntry.upvotes_count, downvotes: huntEntry.downvotes_count,
            viewerVote: vote?.value || 0, ratingAverage: huntEntry.rating_average === null ? null : Number(huntEntry.rating_average),
            ratingCount: huntEntry.rating_count, commentsCount: huntEntry.comments_count,
            hasDetails: Boolean((huntEntry as { long_description?: string | null }).long_description?.trim()) || (mediaCount || 0) > 0
          }
        }
      } catch {
        result.hunt = null
      }
    }

    const achievements = Array.isArray(dbEntry.saas_achievements) ? dbEntry.saas_achievements : []
    const achievement = achievements.reduce((latest: any, item: any) => (
      !latest || item.unlocked_at > latest.unlocked_at ? item : latest
    ), null)
    const milestone = parseInt(achievement?.achievement_type, 10)
    if (milestone > 0) {
      result.latestMilestone = milestone
      result.latestMilestoneBadgeUrl = getMilestoneBadgeUrl(milestone)
    }

    const founderData = Array.isArray(dbEntry.founder) ? dbEntry.founder[0] : dbEntry.founder
    if (founderData && !masked) {
      result.founderAvatar = founderData.avatar_url || null
      result.founderBio = founderData.bio || null
      result.founderSocials = {
        twitterUrl: founderData.twitter_url,
        linkedinUrl: founderData.linkedin_url,
        instagramUrl: founderData.instagram_url
      }
    }

    return result
  }

  throw createError({ statusCode: 404, message: 'SaaS not found' })
})
