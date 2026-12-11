import { supabase } from '~/server/lib/supabase'
import { deleteHuntObject, listHuntObjects } from '../../services/media-storage.service'
import { requireHunt } from '../../utils/http'
import { assertSecret, requireMethod } from '~/server/utils/secretGuard'

export default defineEventHandler(async (event) => {
  requireMethod(event, ['GET', 'POST']) // Vercel Cron llama con GET
  requireHunt(event)
  assertSecret(event, process.env.CRON_SECRET, { headerNames: ['authorization'] })
  const now = new Date().toISOString()
  const { data: expired, error } = await supabase.from('hunt_media_uploads').select('id').lte('expires_at', now).limit(1000)
  if (error) {
    console.error('[hunt/maintenance] uploads:', error.message)
    throw createError({ statusCode: 503, statusMessage: 'Hunt maintenance unavailable' })
  }
  for (const upload of expired || []) {
    await supabase.from('hunt_media_uploads').delete().eq('id', upload.id)
  }
  const { error: rateError } = await supabase.from('hunt_rate_limits').delete().lte('expires_at', now)
  if (rateError) {
    console.error('[hunt/maintenance] rate limits:', rateError.message)
    throw createError({ statusCode: 503, statusMessage: 'Rate limit cleanup failed' })
  }

  const { data: media, error: mediaError } = await supabase.from('hunt_media').select('avif_key,webp_key,thumbnail_key')
  if (mediaError) {
    console.error('[hunt/maintenance] media:', mediaError.message)
    throw createError({ statusCode: 503, statusMessage: 'Media reconciliation unavailable' })
  }
  const knownKeys = new Set((media || []).flatMap(row => [row.avif_key, row.webp_key, row.thumbnail_key]))
  let orphanObjectsRemoved = 0
  let cursor: string | undefined
  do {
    const page = await listHuntObjects('hunt/', cursor)
    for (const object of page.objects) {
      const key = object.key || `hunt/${object.name}`
      if (!object.updated_at || Date.now() - new Date(object.updated_at).getTime() < 24 * 60 * 60_000) continue
      if (!knownKeys.has(key)) {
        await deleteHuntObject(key)
        orphanObjectsRemoved++
      }
    }
    cursor = page.hasNext ? page.nextCursor : undefined
  } while (cursor)
  return { expiredUploadsRemoved: expired?.length || 0, expiredRateLimitsRemoved: true, orphanObjectsRemoved }
})
