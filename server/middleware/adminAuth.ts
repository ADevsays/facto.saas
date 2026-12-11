import { assertSecret } from '~/server/utils/secretGuard'

const ADMIN_PREFIX = '/api/admin'

/**
 * Normaliza la ruta antes de comparar: decodifica (varias pasadas, para
 * `%2561dmin`), pasa a minúsculas, quita `./` y colapsa `//`.
 * Devuelve null si la codificación es inválida.
 */
function normalizePath(raw: string): string | null {
  let current = raw
  for (let pass = 0; pass < 5; pass++) {
    let decoded: string
    try {
      decoded = decodeURIComponent(current)
    } catch {
      return null
    }
    if (decoded === current) break
    current = decoded
  }
  return current
    .toLowerCase()
    .replace(/\\/g, '/')
    .replace(/(\/\.\/)+/g, '/')
    .replace(/\/{2,}/g, '/')
}

export default defineEventHandler((event) => {
  const url = getRequestURL(event)
  const normalized = normalizePath(url.pathname)

  // Ruta mal codificada: se trata como admin (fail-closed).
  if (normalized === null) {
    assertSecret(event, process.env.ADMIN_SECRET_KEY, { headerNames: ['x-admin-key', 'authorization'] })
    throw createError({ statusCode: 400, statusMessage: 'Bad Request' })
  }

  if (!normalized.startsWith(ADMIN_PREFIX)) return

  assertSecret(event, process.env.ADMIN_SECRET_KEY, { headerNames: ['x-admin-key', 'authorization'] })
})
