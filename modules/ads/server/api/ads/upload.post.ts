import { supabase } from '~/server/lib/supabase'
import { whopService } from '~/server/services/whop'

type DetectedImage = { ext: 'png' | 'jpg' | 'webp' | 'gif' | 'ico', mime: string }

/** Tipo real por bytes mágicos. Nunca se fía del nombre ni del MIME del cliente. SVG no se admite. */
function detectImage(buf: Buffer): DetectedImage | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', mime: 'image/png' }
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' }
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' }
  }
  const head6 = buf.length >= 6 ? buf.subarray(0, 6).toString('ascii') : ''
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    return { ext: 'gif', mime: 'image/gif' }
  }
  if (buf.length >= 4 && buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) {
    return { ext: 'ico', mime: 'image/x-icon' }
  }
  return null
}

export default defineEventHandler(async (event) => {
  // 0. Solo con un token de setup válido, no usado y no ad-free (sin token no hay subida)
  const token = String(getQuery(event).token || '').trim()
  const membership = token ? await whopService.getActiveUnusedMembershipById(token) : null
  if (!membership || membership.id.startsWith('ad_free_')) {
    throw createError({ statusCode: 403, message: 'Token inválido o expirado.' })
  }

  // 0b. Rechaza por tamaño antes de leer el cuerpo. Margen de 64 KB para las cabeceras multipart.
  const MAX_BODY_BYTES = 5 * 1024 * 1024 + 64 * 1024
  const contentLength = Number(getRequestHeader(event, 'content-length'))
  if (!Number.isFinite(contentLength) || contentLength <= 0) {
    throw createError({ statusCode: 411, message: 'Falta el tamaño de la subida.' })
  }
  if (contentLength > MAX_BODY_BYTES) {
    throw createError({ statusCode: 413, message: 'El archivo supera el tamaño máximo permitido de 5 MB.' })
  }

  const formData = await readMultipartFormData(event)
  
  if (!formData || formData.length === 0) {
    throw createError({ statusCode: 400, message: 'No se envió ningún archivo.' })
  }
  
  const file = formData[0]
  if (!file.filename || !file.data) {
    throw createError({ statusCode: 400, message: 'El archivo de imagen no es válido.' })
  }

  // 1. Extensión permitida (SVG fuera)
  const fileExt = (file.filename.split('.').pop() || '').toLowerCase()
  const allowedExts = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'ico']

  if (!allowedExts.includes(fileExt)) {
    throw createError({
      statusCode: 400,
      message: `El formato ".${fileExt || 'desconocido'}" no es compatible. Por favor sube una imagen en formato PNG, JPG, WEBP o GIF.`
    })
  }

  // 2. MIME declarado: solo filtro grosero, la decisión final es por bytes
  const declaredMime = (file.type || '').toLowerCase()
  if (declaredMime && !declaredMime.startsWith('image/')) {
    throw createError({
      statusCode: 400,
      message: 'El archivo seleccionado no es una imagen válida.'
    })
  }

  // 3. Tamaño máximo 5 MB
  const MAX_SIZE = 5 * 1024 * 1024
  if (file.data.length > MAX_SIZE) {
    throw createError({
      statusCode: 400,
      message: 'El archivo supera el tamaño máximo permitido de 5 MB.'
    })
  }

  // 4. Contenido real: debe ser un raster reconocido por sus bytes
  const detected = detectImage(file.data)
  if (!detected) {
    throw createError({
      statusCode: 400,
      message: 'El archivo no es una imagen válida. Sube un PNG, JPG, WEBP, GIF o ICO.'
    })
  }

  // 5. Optimizar rasters con Sharp (WebP, máx. 256x256). GIF e ICO se guardan tal cual.
  let uploadBuffer: Buffer = file.data
  let finalExt: string = detected.ext
  let targetMime: string = detected.mime

  const isVectorOrAnimated = detected.ext === 'gif' || detected.ext === 'ico'
  if (!isVectorOrAnimated) {
    try {
      // @ts-ignore - optional dynamic optimization module
      const sharpModule = await import('sharp').then((m: any) => m.default || m).catch(() => null)
      if (sharpModule) {
        uploadBuffer = await sharpModule(file.data)
          .resize(256, 256, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 85, effort: 4 })
          .toBuffer()
        finalExt = 'webp'
        targetMime = 'image/webp'
      }
    } catch (optErr) {
      console.warn('[Ads Upload] Image optimization warning, using original buffer:', optErr)
    }
  }

  // 6. Subir a Supabase Storage (bucket saas_logos para evitar adblockers)
  const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${finalExt}`

  let bucket = 'saas_logos'
  let uploadRes = await supabase.storage.from(bucket).upload(fileName, uploadBuffer, {
    contentType: targetMime,
    upsert: true
  })

  // Fallback a ads_images. Se sube el mismo buffer y mime que el principal.
  if (uploadRes.error && uploadRes.error.message?.toLowerCase().includes('bucket not found')) {
    bucket = 'ads_images'
    uploadRes = await supabase.storage.from(bucket).upload(fileName, uploadBuffer, {
      contentType: targetMime,
      upsert: true
    })
  }

  if (uploadRes.error) {
    console.error('[Ads Upload] Supabase storage upload error:', uploadRes.error)
    throw createError({
      statusCode: 500,
      message: 'No fue posible guardar la imagen en el servidor. Por favor intenta con otra imagen o introduce una URL directa.'
    })
  }

  const { data: publicUrlData } = supabase.storage
    .from(bucket)
    .getPublicUrl(fileName)

  return { imageUrl: publicUrlData.publicUrl }
})
