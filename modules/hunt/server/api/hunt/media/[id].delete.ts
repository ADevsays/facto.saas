import { supabase } from '~/server/lib/supabase'
import { deleteHuntObject } from '../../../services/media-storage.service'
import { getEntryOwner } from '../../../services/owner.service'
import { requireHunt, requireUuid } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const mediaId = requireUuid(getRouterParam(event, 'id'))
  const { data: media } = await supabase.from('hunt_media').select('id,entry_id,avif_key,webp_key,thumbnail_key').eq('id', mediaId).maybeSingle()
  if (!media) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  await getEntryOwner(event, media.entry_id)
  try {
    await Promise.all([media.avif_key, media.webp_key, media.thumbnail_key].map(key => deleteHuntObject(key)))
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Media storage could not delete all variants' })
  }
  const { error } = await supabase.from('hunt_media').delete().eq('id', mediaId)
  if (error) throw createError({ statusCode: 503, statusMessage: 'Media record could not be removed' })
  const { data: remaining } = await supabase.from('hunt_media').select('id').eq('entry_id', media.entry_id).order('sort_order', { ascending: true })
  const reordered = await supabase.rpc('hunt_reorder_media', { p_entry_id: media.entry_id, p_media_ids: (remaining || []).map(item => item.id) })
  if (reordered.error) throw createError({ statusCode: 503, statusMessage: 'Media removed but ordering could not be refreshed' })
  return { deleted: true }
})
