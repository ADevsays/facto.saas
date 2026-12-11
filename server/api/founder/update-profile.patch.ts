import { supabase } from '~/server/lib/supabase'
import { uploadOptimizedLogo } from '~/server/utils/logo-storage'
import {
  getFounderSessionEmail,
  parseBoundedText,
  parseHttpsUrl,
  parseProfileName
} from '~/modules/add-saas/server/utils/founder-guards'

const AVATAR_MAX_BYTES = 512 * 1024
const AVATAR_DATA_URL_PATTERN = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/
const BIO_MAX = 2000
const COUNTRY_SLUG_MAX = 60
const SOCIAL_FIELDS = [
  ['twitterUrl', 'twitter_url'],
  ['linkedinUrl', 'linkedin_url'],
  ['instagramUrl', 'instagram_url'],
] as const

function badRequest(message: string): never {
  throw createError({ statusCode: 400, message })
}

/** Acepta solo PNG, JPEG o WebP de hasta 512 KB decodificados. Devuelve el data URL compacto o null. */
function parseAvatarDataUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const compact = value.replace(/\s+/g, '')
  const match = compact.match(AVATAR_DATA_URL_PATTERN)
  if (!match) return null
  const bytes = Buffer.from(match[2], 'base64').length
  if (bytes === 0 || bytes > AVATAR_MAX_BYTES) return null
  return compact
}

export default defineEventHandler(async (event) => {
  const token = getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token')
  const email = await getFounderSessionEmail(token)

  if (!email) {
    throw createError({ statusCode: 401, message: 'Unauthorized session' })
  }

  const body = await readBody<{
    name?: string
    avatarUrl?: string
    avatarFileBase64?: string
    bio?: string
    countrySlug?: string
    twitterUrl?: string
    linkedinUrl?: string
    instagramUrl?: string
  }>(event)

  if (!body || typeof body !== 'object') {
    badRequest('Cuerpo de la petición inválido')
  }

  const updateData: Record<string, unknown> = { email }

  if (body.name !== undefined) {
    const name = parseProfileName(body.name)
    if (!name) badRequest('El nombre debe tener entre 1 y 80 caracteres y no puede incluir comas ni paréntesis.')
    updateData.name = name
  }

  if (body.bio !== undefined) {
    const bio = parseBoundedText(body.bio, BIO_MAX)
    if (bio === null) badRequest('La bio es inválida o supera los 2000 caracteres.')
    updateData.bio = bio || null
  }

  if (body.countrySlug !== undefined) {
    const countrySlug = parseBoundedText(body.countrySlug, COUNTRY_SLUG_MAX)
    if (countrySlug === null || !/^[a-z0-9-]*$/.test(countrySlug)) badRequest('El país no es válido.')
    updateData.country_slug = countrySlug || null
  }

  for (const [field, column] of SOCIAL_FIELDS) {
    const value = body[field]
    if (value === undefined) continue
    if (value === null || value === '') {
      updateData[column] = null
      continue
    }
    const url = parseHttpsUrl(value)
    if (!url) badRequest(`La URL de ${field} debe ser https y válida.`)
    updateData[column] = url
  }

  if (body.avatarFileBase64 !== undefined && body.avatarFileBase64 !== null && body.avatarFileBase64 !== '') {
    const dataUrl = parseAvatarDataUrl(body.avatarFileBase64)
    if (!dataUrl) badRequest('El avatar debe ser una imagen PNG, JPEG o WebP de máximo 512 KB.')
    try {
      updateData.avatar_url = await uploadOptimizedLogo(dataUrl)
    } catch (error) {
      console.error('[update-profile] Error optimizing avatar:', error)
      badRequest('No fue posible procesar el avatar.')
    }
  } else if (body.avatarUrl !== undefined) {
    if (body.avatarUrl === null || body.avatarUrl === '') {
      updateData.avatar_url = null
    } else {
      const avatarUrl = parseHttpsUrl(body.avatarUrl)
      if (!avatarUrl) badRequest('La URL del avatar debe ser https y válida.')
      updateData.avatar_url = avatarUrl
    }
  }

  const { data: founder, error: updateError } = await supabase
    .from('founders')
    .upsert(updateData, { onConflict: 'email' })
    .select('*')
    .single()

  if (updateError) {
    throw createError({ statusCode: 500, message: 'Failed to update founder profile' })
  }

  return { success: true, founder }
})
