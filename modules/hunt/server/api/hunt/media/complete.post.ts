import { supabase } from '~/server/lib/supabase'
import { getEntryOwner } from '../../../services/owner.service'
import { getHuntActor } from '../../../services/actor.service'
import { enforceHuntLimit } from '../../../services/rate-limit.service'
import { deleteHuntObject, getHuntPublicUrl, HUNT_MAX_UPLOAD_BYTES, optimizeAndStoreHuntImage, validateHuntImage } from '../../../services/media-storage.service'
import { requireHunt, requireUuid } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  // Content-Length obligatorio: un envío chunked lo omite y se leería entero en memoria antes de validar.
  const declaredLength = Number(getHeader(event, 'content-length'))
  if (!Number.isFinite(declaredLength) || declaredLength <= 0) {
    throw createError({ statusCode: 411, statusMessage: 'Content-Length required', data: { code: 'invalid_media' } })
  }
  if (declaredLength > HUNT_MAX_UPLOAD_BYTES + 64 * 1024) {
    throw createError({ statusCode: 413, statusMessage: 'Screenshot upload is too large', data: { code: 'invalid_media' } })
  }
  const parts = await readMultipartFormData(event)
  const field = (name: string) => parts?.find(part => part.name === name)?.data.toString('utf8')
  const entryId = requireUuid(field('entryId') || undefined)
  const uploadId = requireUuid(field('uploadId') || undefined)
  const file = parts?.find(part => part.name === 'file' && part.filename)
  const altTextField = field('altText')
  const { entry, startup } = await getEntryOwner(event, entryId)
  const actorId = await getHuntActor(event, true)
  if (!actorId) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  await enforceHuntLimit(event, actorId, 'media_upload_complete', 20, 60, 3600)
  const { data: upload } = await supabase.from('hunt_media_uploads').select('*').eq('id', uploadId).eq('entry_id', entryId).maybeSingle()
  if (!upload || new Date(upload.expires_at) <= new Date()) throw createError({ statusCode: 410, statusMessage: 'Upload expired', data: { code: 'upload_expired' } })
  if (upload.status === 'completed' && upload.media_id) {
    const { data: media } = await supabase.from('hunt_media').select('*').eq('id', upload.media_id).maybeSingle()
    if (media) return { ...media, avifUrl: getHuntPublicUrl(media.avif_key), webpUrl: getHuntPublicUrl(media.webp_key), thumbnailUrl: getHuntPublicUrl(media.thumbnail_key) }
  }
  if (!['pending', 'failed'].includes(upload.status)) throw createError({ statusCode: 409, statusMessage: 'Upload cannot be completed', data: { code: 'invalid_media' } })
  if (!file?.data?.length || file.data.length > HUNT_MAX_UPLOAD_BYTES || file.data.length !== upload.declared_bytes || file.type !== upload.declared_mime) {
    await supabase.from('hunt_media_uploads').update({ status: 'failed', error_code: 'invalid_media', updated_at: new Date().toISOString() }).eq('id', uploadId)
    throw createError({ statusCode: 422, statusMessage: 'Uploaded file does not match declared metadata', data: { code: 'invalid_media' } })
  }
  try { await validateHuntImage(file.data, upload.declared_mime) }
  catch (error) {
    await supabase.from('hunt_media_uploads').update({ status: 'failed', error_code: 'invalid_media', updated_at: new Date().toISOString() }).eq('id', uploadId)
    throw error
  }

  const processing = await supabase.from('hunt_media_uploads').update({ status: 'processing', updated_at: new Date().toISOString() }).eq('id', uploadId).in('status', ['pending', 'failed']).select('id').maybeSingle()
  if (!processing.data) throw createError({ statusCode: 409, statusMessage: 'Upload is already being processed', data: { code: 'invalid_media' } })
  const finalKeys: string[] = []
  try {
    const optimized = await optimizeAndStoreHuntImage(entryId, entry.saas_id, uploadId, file.data)
    finalKeys.push(optimized.avifKey, optimized.webpKey, optimized.thumbnailKey)
    const { count } = await supabase.from('hunt_media').select('id', { count: 'exact', head: true }).eq('entry_id', entryId)
    const sortOrder = count || 0
    if (sortOrder >= 8) throw createError({ statusCode: 409, statusMessage: 'Screenshot limit reached', data: { code: 'media_limit_reached' } })
    const altText = (typeof altTextField === 'string' ? altTextField.normalize('NFKC').trim().slice(0, 160) : '') || `Screenshot ${sortOrder + 1} of ${startup.name || 'startup'}`
    const { data: media, error } = await supabase.from('hunt_media').insert({ id: optimized.id, entry_id: entryId, sort_order: sortOrder,
      avif_key: optimized.avifKey, webp_key: optimized.webpKey, thumbnail_key: optimized.thumbnailKey,
      width: optimized.width, height: optimized.height, avif_bytes: optimized.avifBuffer.length, webp_bytes: optimized.webpBuffer.length, alt_text: altText })
      .select('id,entry_id,sort_order,width,height,alt_text,avif_key,webp_key,thumbnail_key').single()
    if (error || !media) throw createError({ statusCode: 409, statusMessage: 'Unable to save screenshot metadata', data: { code: 'media_limit_reached' } })
    const { error: updateError } = await supabase.from('hunt_media_uploads').update({ status: 'completed', media_id: media.id, updated_at: new Date().toISOString() }).eq('id', uploadId)
    if (updateError) {
      await supabase.from('hunt_media').delete().eq('id', media.id)
      throw createError({ statusCode: 503, statusMessage: 'Unable to complete upload record' })
    }
    return { ...media, avifUrl: getHuntPublicUrl(media.avif_key), webpUrl: getHuntPublicUrl(media.webp_key), thumbnailUrl: getHuntPublicUrl(media.thumbnail_key) }
  } catch (error) {
    await Promise.all(finalKeys.map(key => deleteHuntObject(key).catch(() => {})))
    await supabase.from('hunt_media_uploads').update({ status: 'failed', error_code: 'processing_failed', updated_at: new Date().toISOString() }).eq('id', uploadId)
    throw error
  }
})
