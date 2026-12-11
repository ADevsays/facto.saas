import { supabase } from '~/server/lib/supabase'
import { getHuntOwner } from '../../services/owner.service'
import { getHuntPublicUrl } from '../../services/media-storage.service'
import { requireHunt, requireUuid } from '../../utils/http'
import { isMissingColumn, withoutLongDescription } from '../../utils/schema-compat'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const saasId = requireUuid(String(getQuery(event).saasId || ''))
  const { startup } = await getHuntOwner(event, saasId)
  const columns = 'id,saas_id,status,tagline,long_description,launch_date,launched_at'
  let { data: entry, error } = await supabase.from('hunt_entries').select(columns).eq('saas_id', saasId).maybeSingle()
  if (isMissingColumn(error)) ({ data: entry, error } = await supabase.from('hunt_entries').select(withoutLongDescription(columns)).eq('saas_id', saasId).maybeSingle() as any)
  if (error) throw createError({ statusCode: 503, statusMessage: 'Unable to load Hunt entry' })
  if (!entry) return { entry: null, media: [], startupStatus: startup.status }
  const { data: media } = await supabase.from('hunt_media').select('id,sort_order,alt_text,width,height,avif_key,webp_key,thumbnail_key').eq('entry_id', entry.id).order('sort_order', { ascending: true })
  return { entry, media: (media || []).map(item => ({ ...item, avifUrl: getHuntPublicUrl(item.avif_key), webpUrl: getHuntPublicUrl(item.webp_key), thumbnailUrl: getHuntPublicUrl(item.thumbnail_key) })), startupStatus: startup.status }
})
