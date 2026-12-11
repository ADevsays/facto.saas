import crypto from 'node:crypto'
import type { H3Event } from 'h3'

/**
 * Comprobación de secretos compartida (cron, admin, migraciones).
 *
 * - Falla CERRADO: si el secreto esperado no está definido o está vacío, lanza 500.
 * - Compara con crypto.timingSafeEqual (las longitudes deben coincidir).
 * - Acepta solo cabeceras: `Authorization: Bearer <secreto>` y, si se pide, `x-admin-key`.
 * - NUNCA acepta el secreto por query string ni confía en `x-vercel-cron`.
 */

export type SecretHeader = 'authorization' | 'x-admin-key'

export interface SecretGuardOptions {
  headerNames?: SecretHeader[]
}

function candidatesFrom(event: H3Event, headerNames: SecretHeader[]): string[] {
  const values: string[] = []
  for (const name of headerNames) {
    const raw = getHeader(event, name)
    if (typeof raw !== 'string' || raw.length === 0) continue
    if (name === 'authorization') {
      const match = raw.match(/^Bearer\s+(.+)$/i)
      if (match) values.push(match[1].trim())
    } else {
      values.push(raw.trim())
    }
  }
  return values
}

function safeEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

/** Devuelve true solo si el secreto esperado existe y alguna cabecera permitida lo presenta. No lanza. */
export function matchesSecret(event: H3Event, envValue: string | undefined, options: SecretGuardOptions = {}): boolean {
  const expected = typeof envValue === 'string' ? envValue.trim() : ''
  if (!expected) return false
  const headerNames = options.headerNames ?? ['authorization']
  return candidatesFrom(event, headerNames).some(candidate => safeEqual(candidate, expected))
}

/** Lanza 500 si el secreto no está configurado y 401 si no coincide. */
export function assertSecret(event: H3Event, envValue: string | undefined, options: SecretGuardOptions = {}): void {
  const expected = typeof envValue === 'string' ? envValue.trim() : ''
  if (!expected) {
    console.error('[secretGuard] Secreto de servidor no configurado')
    throw createError({ statusCode: 500, statusMessage: 'Server misconfigured' })
  }
  if (!matchesSecret(event, expected, options)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
}

/** Restringe los métodos HTTP permitidos; el resto responde 405. */
export function requireMethod(event: H3Event, methods: string[]): void {
  const method = (event.method || 'GET').toUpperCase()
  if (!methods.includes(method)) {
    throw createError({ statusCode: 405, statusMessage: 'Method Not Allowed' })
  }
}
