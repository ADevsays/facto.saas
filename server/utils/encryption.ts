import crypto from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'

/**
 * Clave de cifrado de proveedores. Sin valor por defecto: si NUXT_ENCRYPTION_KEY
 * falta, el servidor falla en vez de cifrar con una clave pública.
 */
function getSecretKey() {
  const secret = useRuntimeConfig().encryptionKey
  if (typeof secret !== 'string' || secret.length === 0) {
    console.error('[encryption] NUXT_ENCRYPTION_KEY no está configurada')
    throw createError({ statusCode: 500, statusMessage: 'Server misconfigured' })
  }
  return crypto.createHash('sha256').update(secret).digest()
}

export function encryptProviderKey(text: string): string {
  const iv = crypto.randomBytes(16)
  const cipher = crypto.createCipheriv(ALGORITHM, getSecretKey(), iv)

  let encrypted = cipher.update(text, 'utf8', 'hex')
  encrypted += cipher.final('hex')
  const authTag = cipher.getAuthTag().toString('hex')

  // Formato: iv:datos_encriptados:authTag
  return `${iv.toString('hex')}:${encrypted}:${authTag}`
}

export function decryptProviderKey(encoded: string): string {
  if (!encoded) return ''

  // Sin fallback de Base64 en claro: un valor que no sea AES-GCM se rechaza.
  // Migración pendiente: las llaves antiguas en Base64 deben re-cifrarse antes de desplegar.
  const parts = encoded.split(':')
  if (parts.length !== 3) {
    console.error('[Decryption] Formato de llave de proveedor no reconocido')
    throw createError({ statusCode: 500, statusMessage: 'Provider key decryption failed' })
  }

  try {
    const [ivHex, encryptedHex, authTagHex] = parts
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      getSecretKey(),
      Buffer.from(ivHex, 'hex')
    )
    decipher.setAuthTag(Buffer.from(authTagHex, 'hex'))

    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8')
    decrypted += decipher.final('utf8')
    return decrypted
  } catch {
    console.error('[Decryption] AES provider key could not be decrypted; check NUXT_ENCRYPTION_KEY consistency.')
    throw createError({ statusCode: 500, statusMessage: 'Provider key decryption failed' })
  }
}
