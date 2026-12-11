import sharp, { type Metadata } from 'sharp'
import { randomUUID } from 'node:crypto'
import { supabase } from '~/server/lib/supabase'

export const HUNT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024
export const HUNT_ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const
export const HUNT_MEDIA_BUCKET = 'saas_logos'

export async function putHuntObject(key: string, body: Buffer, contentType: string) {
  const { error } = await supabase.storage.from(HUNT_MEDIA_BUCKET).upload(key, body, {
    contentType,
    cacheControl: '31536000',
    upsert: false
  })
  if (error) throw createError({ statusCode: 503, statusMessage: 'Supabase Storage upload failed', data: { code: 'hunt_media_unavailable' } })
}

export async function deleteHuntObject(key: string) {
  const { error } = await supabase.storage.from(HUNT_MEDIA_BUCKET).remove([key])
  if (error) throw createError({ statusCode: 503, statusMessage: 'Supabase Storage delete failed', data: { code: 'hunt_media_unavailable' } })
}

export async function listHuntObjects(prefix: string, cursor?: string) {
  const { data, error } = await supabase.storage.from(HUNT_MEDIA_BUCKET).listV2({ prefix, cursor, limit: 1000, with_delimiter: false })
  if (error || !data) throw createError({ statusCode: 503, statusMessage: 'Supabase Storage listing failed', data: { code: 'hunt_media_unavailable' } })
  return data
}

export function getHuntPublicUrl(key: string) {
  return supabase.storage.from(HUNT_MEDIA_BUCKET).getPublicUrl(key).data.publicUrl
}

function detectMime(format?: string) {
  return ({ jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif' } as Record<string, string>)[format || ''] || null
}

export async function validateHuntImage(input: Buffer, declaredMime: string) {
  let metadata: Metadata
  try { metadata = await sharp(input, { limitInputPixels: 40_000_000, animated: false, failOn: 'error' }).metadata() }
  catch { throw createError({ statusCode: 422, statusMessage: 'Image contents are invalid', data: { code: 'invalid_media' } }) }
  const actualMime = detectMime(metadata.format)
  if (!actualMime || actualMime !== declaredMime || (metadata.pages || 1) > 1 || !metadata.width || !metadata.height) {
    throw createError({ statusCode: 422, statusMessage: 'Image MIME or dimensions are invalid', data: { code: 'invalid_media' } })
  }
}

async function encodeImage(input: Buffer) {
  try { return await encodeImageUnchecked(input) }
  catch (error: any) {
    if (error?.statusCode) throw error
    // sharp falla al decodificar archivos truncados o corruptos: es un problema del archivo, no del servidor.
    throw createError({ statusCode: 422, statusMessage: 'Image contents are invalid', data: { code: 'invalid_media' } })
  }
}

async function encodeImageUnchecked(input: Buffer) {
  const source = sharp(input, { limitInputPixels: 40_000_000, animated: false, failOn: 'error' })
  let metadata: Metadata
  try { metadata = await source.metadata() }
  catch { throw createError({ statusCode: 422, statusMessage: 'Image contents are invalid', data: { code: 'invalid_media' } }) }
  if (!detectMime(metadata.format) || (metadata.pages || 1) > 1 || !metadata.width || !metadata.height) {
    throw createError({ statusCode: 422, statusMessage: 'Invalid screenshot format', data: { code: 'invalid_media' } })
  }
  const width = metadata.width
  const height = metadata.height
  let output: { avif: Buffer; webp: Buffer; thumbnail: Buffer; width: number; height: number; sourceMime: string } | null = null
  for (let longSide = 1600; longSide >= 960; longSide = Math.max(960, Math.floor(longSide * 0.85))) {
    const resize = (quality: number, format: 'avif' | 'webp') => sharp(input, { limitInputPixels: 40_000_000 }).rotate()
      .resize({ width: longSide, height: longSide, fit: 'inside', withoutEnlargement: true })
      .toFormat(format, format === 'avif' ? { quality, effort: 5 } : { quality, effort: 5 }).toBuffer()
    for (let avifQuality = 55; avifQuality >= 35; avifQuality -= 5) {
      const avif = await resize(avifQuality, 'avif')
      if (avif.length > 350 * 1024) continue
      for (let webpQuality = 76; webpQuality >= 52; webpQuality -= 6) {
        const webp = await resize(webpQuality, 'webp')
        if (webp.length > 450 * 1024) continue
        let thumb: Buffer | null = null
        for (const thumbSize of [480, 420, 360]) {
          for (let thumbQuality = 70; thumbQuality >= 45; thumbQuality -= 5) {
            const candidate = await sharp(input, { limitInputPixels: 40_000_000 }).rotate().resize({ width: thumbSize, height: thumbSize, fit: 'inside', withoutEnlargement: true }).webp({ quality: thumbQuality, effort: 5 }).toBuffer()
            if (candidate.length <= 90 * 1024) { thumb = candidate; break }
          }
          if (thumb) break
        }
        if (!thumb) continue
        const mainMeta = await sharp(webp).metadata()
        output = { avif, webp, thumbnail: thumb, width: mainMeta.width || width, height: mainMeta.height || height, sourceMime: detectMime(metadata.format)! }
        break
      }
      if (output) break
    }
    if (output || longSide === 960) break
  }
  if (!output) throw createError({ statusCode: 422, statusMessage: 'Screenshot cannot meet the optimization budget', data: { code: 'image_cannot_be_optimized' } })
  return output
}

export async function optimizeAndStoreHuntImage(entryId: string, saasId: string, uploadId: string, input: Buffer) {
  const result = await encodeImage(input)
  const mediaId = randomUUID()
  const root = `hunt/${saasId}/${mediaId}`
  const keys = { avif: `${root}/main.avif`, webp: `${root}/main.webp`, thumbnail: `${root}/thumb.webp` }
  try {
    await Promise.all([
      putHuntObject(keys.avif, result.avif, 'image/avif'),
      putHuntObject(keys.webp, result.webp, 'image/webp'),
      putHuntObject(keys.thumbnail, result.thumbnail, 'image/webp')
    ])
  } catch (error) {
    await Promise.all(Object.values(keys).map(key => deleteHuntObject(key).catch(() => {})))
    throw error
  }
  return { id: mediaId, entryId, uploadId, avifKey: keys.avif, webpKey: keys.webp, thumbnailKey: keys.thumbnail,
    avifBuffer: result.avif, webpBuffer: result.webp, thumbnailBuffer: result.thumbnail,
    width: result.width, height: result.height, sourceMime: result.sourceMime }
}
