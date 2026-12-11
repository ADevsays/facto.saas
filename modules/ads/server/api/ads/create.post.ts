import crypto from 'node:crypto'
import { supabase } from '~/server/lib/supabase'
import { stripMetaTags } from '~/modules/ads/server/services/ads'
import type { AdPayload } from '../../../types'

// Mismo mecanismo que server/middleware/adminAuth.ts: encabezado x-admin-key contra ADMIN_SECRET_KEY.
// Sin secreto configurado, siempre se rechaza.
function isAdminRequest(event: any): boolean {
  const expected = process.env.ADMIN_SECRET_KEY || ''
  const received = getHeader(event, 'x-admin-key') || ''
  if (!expected || !received) return false
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export default defineEventHandler(async (event) => {
  if (!isAdminRequest(event)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const payload = await readBody<AdPayload>(event)

  if (!payload?.name || !payload.description || !payload.url || !payload.image_url) {
    throw createError({ statusCode: 400, statusMessage: 'Missing required fields' })
  }

  const url = String(payload.url).trim()
  let parsedUrl: URL
  try {
    parsedUrl = new URL(url)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'La URL no es válida.' })
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw createError({ statusCode: 400, statusMessage: 'La URL debe ser http o https.' })
  }

  // Inactivo hasta revisión manual. Cualquier <!--meta de entrada se elimina.
  const { data, error } = await supabase
    .from('ads')
    .insert({
      name: payload.name,
      description: stripMetaTags(String(payload.description)),
      url,
      image_url: payload.image_url,
      is_active: false
    })
    .select()
    .single()

  if (error) {
    throw createError({ statusCode: 500, statusMessage: error.message })
  }

  return data
})
