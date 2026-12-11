import { randomUUID } from 'node:crypto'
import { supabase } from '~/server/lib/supabase'
import { getEntryOwner } from '../../../services/owner.service'
import { enforceHuntLimit } from '../../../services/rate-limit.service'
import { getHuntActor } from '../../../services/actor.service'
import { HUNT_ALLOWED_MIME, HUNT_MAX_UPLOAD_BYTES } from '../../../services/media-storage.service'
import { readHuntBody, requireHunt, requireUuid } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const body = await readHuntBody<{ entryId?: string; filename?: string; mime?: string; bytes?: number }>(event, 2 * 1024)
  const entryId = requireUuid(body?.entryId || undefined)
  const { entry } = await getEntryOwner(event, entryId)
  const mime = String(body.mime || '')
  const bytes = Number(body.bytes)
  if (!(HUNT_ALLOWED_MIME as readonly string[]).includes(mime) || !Number.isInteger(bytes) || bytes < 1 || bytes > HUNT_MAX_UPLOAD_BYTES) {
    throw createError({ statusCode: 422, statusMessage: 'Invalid image metadata', data: { code: 'invalid_media' } })
  }
  const filename = String(body.filename || 'screenshot').replace(/[\\/\0]/g, '_').slice(0, 255)
  const [{ count: mediaCount }, { count: uploadCount }] = await Promise.all([
    supabase.from('hunt_media').select('id', { count: 'exact', head: true }).eq('entry_id', entryId),
    supabase.from('hunt_media_uploads').select('id', { count: 'exact', head: true }).eq('entry_id', entryId).in('status', ['pending','processing']).gt('expires_at', new Date().toISOString())
  ])
  if ((mediaCount || 0) + (uploadCount || 0) >= 8) throw createError({ statusCode: 409, statusMessage: 'Screenshot limit reached', data: { code: 'media_limit_reached' } })
  const actorId = await getHuntActor(event, true)
  if (!actorId) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  await enforceHuntLimit(event, actorId, 'media_upload', 20, 60, 3600)
  const uploadId = randomUUID()
  const uploadReference = `hunt-upload/${entryId}/${uploadId}`
  const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString()
  const { error } = await supabase.from('hunt_media_uploads').insert({ id: uploadId, entry_id: entry.id, upload_reference: uploadReference,
    original_filename: filename, declared_mime: mime, declared_bytes: bytes, expires_at: expiresAt })
  if (error) throw createError({ statusCode: 503, statusMessage: 'Unable to create upload' })
  return { uploadId, expiresAt }
})
