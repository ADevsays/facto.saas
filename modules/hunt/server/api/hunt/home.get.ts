import { requireHunt } from '../../utils/http'
import { supabase } from '~/server/lib/supabase'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const projection = 'id,saas_id,tagline,launch_date,upvotes_count,downvotes_count,vote_score,rating_average,rating_count,comments_count,saas_entries!inner(id,name,slug,logo_url,website_url,status,is_incognito,categories!saas_categories(name,slug))'
  let result = await supabase.from('hunt_entries').select(projection).eq('status', 'published').eq('launch_date', today)
    .eq('saas_entries.status', 'published').eq('saas_entries.is_incognito', false)
    .order('vote_score', { ascending: false }).order('upvotes_count', { ascending: false })
    .order('rating_average', { ascending: false, nullsFirst: false }).order('launched_at', { ascending: true }).order('id', { ascending: true }).limit(5)
  let rankingDate: string | null = today
  let isFallbackDate = false
  if (!result.error && !result.data?.length) {
    const latest = await supabase.from('hunt_entries').select('launch_date,saas_entries!inner(id)').eq('status', 'published')
      .eq('saas_entries.status', 'published').eq('saas_entries.is_incognito', false).order('launch_date', { ascending: false }).limit(1).maybeSingle()
    if (latest.data?.launch_date) {
      rankingDate = latest.data.launch_date
      isFallbackDate = rankingDate !== today
      result = await supabase.from('hunt_entries').select(projection).eq('status', 'published').eq('launch_date', rankingDate)
        .eq('saas_entries.status', 'published').eq('saas_entries.is_incognito', false)
        .order('vote_score', { ascending: false }).order('upvotes_count', { ascending: false })
        .order('rating_average', { ascending: false, nullsFirst: false }).order('launched_at', { ascending: true }).order('id', { ascending: true }).limit(5)
    }
  }
  if (result.error) throw createError({ statusCode: 503, statusMessage: 'Hunt ranking unavailable' })
  const items = (result.data || []).map((row: any, index: number) => {
    const saas = row.saas_entries
    const category = Array.isArray(saas.categories) ? saas.categories[0] : saas.categories
    return { entryId: row.id, position: index + 1, saasId: row.saas_id, slug: saas.slug, name: saas.name,
      logoUrl: saas.logo_url, websiteUrl: saas.website_url, tagline: row.tagline, category: category?.name || '',
      categorySlug: category?.slug || '', launchDate: row.launch_date, score: row.vote_score,
      upvotes: row.upvotes_count, downvotes: row.downvotes_count, viewerVote: 0,
      ratingAverage: row.rating_average === null ? null : Number(row.rating_average), ratingCount: row.rating_count,
      commentsCount: row.comments_count }
  })
  return { items, rankingDate, isFallbackDate }
})
