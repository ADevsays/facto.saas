import { supabase } from '~/server/lib/supabase'
import { getHuntActor } from '../../services/actor.service'
import { getHuntAccount, isStartupFounder } from '../../services/account.service'
import { loadCommentsPage } from '../../services/comment.service'
import { getHuntPublicUrl } from '../../services/media-storage.service'
import { requireHunt } from '../../utils/http'
import { isMissingColumn, withoutLongDescription } from '../../utils/schema-compat'
import { normalizeCommentPage } from '../../../utils/comment-thread'

// Detalle social de Hunt para /saas/[slug]. No incrementa views ni daily_views.
export default defineEventHandler(async (event) => {
  requireHunt(event)
  const slug = getRouterParam(event, 'slug')
  if (!slug) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })
  const { data: saas } = await supabase.from('saas_entries').select('id,status,is_incognito,founder_id,founder_email').eq('slug', slug).eq('status', 'published').maybeSingle()
  if (!saas || saas.is_incognito) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })
  const entryColumns = 'id,tagline,launch_date,long_description,vote_score,upvotes_count,downvotes_count,rating_average,rating_count,comments_count'
  let { data: entry, error: entryError } = await supabase.from('hunt_entries').select(entryColumns).eq('saas_id', saas.id).eq('status', 'published').maybeSingle()
  if (isMissingColumn(entryError)) ({ data: entry, error: entryError } = await supabase.from('hunt_entries').select(withoutLongDescription(entryColumns)).eq('saas_id', saas.id).eq('status', 'published').maybeSingle() as any)
  if (entryError) throw createError({ statusCode: 503, statusMessage: 'Unable to load Hunt entry' })
  if (!entry) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })

  const [actorId, account] = await Promise.all([getHuntActor(event), getHuntAccount(event)])
  const viewer = { actorId, accountId: account?.id ?? null }
  const [vote, rating, media, comments] = await Promise.all([
    actorId ? supabase.from('hunt_votes').select('value').eq('entry_id', entry.id).eq('actor_id', actorId).maybeSingle() : Promise.resolve({ data: null }),
    account ? supabase.from('hunt_ratings').select('rating').eq('saas_id', saas.id).eq('account_id', account.id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('hunt_media').select('id,sort_order,avif_key,webp_key,thumbnail_key,width,height,alt_text').eq('entry_id', entry.id).order('sort_order', { ascending: true }),
    loadCommentsPage(entry.id, saas, viewer, normalizeCommentPage(getQuery(event).page))
  ])
  const mediaItems = (media.data || []).map(item => ({ id: item.id, sortOrder: item.sort_order,
    avifUrl: getHuntPublicUrl(item.avif_key), webpUrl: getHuntPublicUrl(item.webp_key), thumbnailUrl: getHuntPublicUrl(item.thumbnail_key),
    width: item.width, height: item.height, altText: item.alt_text }))
  return {
    entry: { entryId: entry.id, tagline: entry.tagline, score: entry.vote_score, upvotes: entry.upvotes_count,
      downvotes: entry.downvotes_count, viewerVote: vote.data?.value || 0,
      ratingAverage: entry.rating_average === null ? null : Number(entry.rating_average), ratingCount: entry.rating_count, commentsCount: entry.comments_count },
    launchDate: (entry as { launch_date?: string | null }).launch_date || null,
    longDescription: (entry as { long_description?: string | null }).long_description || null,
    viewerRating: rating.data?.rating ?? null,
    viewer: { authenticated: !!account, isFounder: isStartupFounder(account, saas) },
    media: mediaItems,
    comments
  }
})
