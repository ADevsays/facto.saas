import { supabase } from '~/server/lib/supabase'
import { isBlockedHostname } from '../../utils/submission'

export const FOUNDER_SESSION_COOKIE = 'facto_founder_token'

const EMAIL_PATTERN = /^[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/

/** Email en minúsculas y sin espacios, o null si el formato no es válido. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) return null
  return email
}

/** Texto recortado con tope de longitud, o null si no es string o se pasa del tope. */
export function parseBoundedText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text.length > max ? null : text
}

/** URL https pública (sin credenciales ni hosts internos), o null. */
export function parseHttpsUrl(value: unknown, maxLength = 500): string | null {
  if (typeof value !== 'string') return null
  const input = value.trim()
  if (!input || input.length > maxLength) return null

  let url: URL
  try {
    url = new URL(input)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  if (isBlockedHostname(url.hostname)) return null
  return url.toString()
}

/** Nombre visible del perfil de fundador: 1 a 80 caracteres sin comas ni paréntesis. */
export function parseProfileName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.trim()
  if (name.length < 1 || name.length > 80 || /[,()]/.test(name)) return null
  return name
}

/** Escapa los comodines de LIKE/ILIKE para comparar texto literal. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, char => `\\${char}`)
}

/** Email del fundador dueño de la sesión vigente, o null. El token viene de la cookie o cabecera. */
export async function getFounderSessionEmail(token: string | null | undefined): Promise<string | null> {
  if (!token || typeof token !== 'string') return null

  const { data: session, error } = await supabase
    .from('founder_sessions')
    .select('founder_email, expires_at')
    .eq('token', token)
    .maybeSingle()

  if (error || !session) return null
  if (!session.expires_at || new Date(session.expires_at) < new Date()) return null
  return normalizeEmail(session.founder_email)
}
