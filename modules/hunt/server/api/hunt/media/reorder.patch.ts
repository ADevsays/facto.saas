import { supabase } from '~/server/lib/supabase'
import { getEntryOwner } from '../../../services/owner.service'
import { readHuntBody, requireHunt, requireUuid } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const body = await readHuntBody<{ entryId?: string; mediaIds?: string[] }>(event, 4 * 1024)
  const entryId = requireUuid(body?.entryId)
  await getEntryOwner(event, entryId)
  if (!Array.isArray(body.mediaIds) || body.mediaIds.length > 8 || body.mediaIds.some(id => !/^[0-9a-f-]{36}$/i.test(id))) {
    throw createError({ statusCode: 422, statusMessage: 'Invalid media order', data: { code: 'invalid_media' } })
  }
  const { error } = await supabase.rpc('hunt_reorder_media', { p_entry_id: entryId, p_media_ids: body.mediaIds })
  if (error) throw createError({ statusCode: 422, statusMessage: 'Media order does not match this entry', data: { code: 'invalid_media' } })
  return { updated: true }
})
