import { supabase } from '~/server/lib/supabase'
import crypto from 'node:crypto'

const MAX_ATTEMPTS = 3
const CAS_RETRIES = 5
const EMAIL_RE = /^[a-z0-9][a-z0-9._+-]{0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/
const CODE_RE = /^\d{6}$/

interface OtpRow { code: string; expires_at: string; attempts: number | null }

function hashCode(code: string, pepper: string): string {
  return crypto.createHmac('sha256', pepper).update(code).digest('hex')
}

function safeHexEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex')
  const bb = Buffer.from(b, 'hex')
  if (ba.length === 0 || ba.length !== bb.length) return false
  return crypto.timingSafeEqual(ba, bb)
}

export default defineEventHandler(async (event) => {
  const body = await readBody<unknown>(event)
  if (!body || typeof body !== 'object') {
    throw createError({ statusCode: 400, statusMessage: 'Solicitud inválida' })
  }
  const { email: rawEmail, code: rawCode } = body as { email?: unknown; code?: unknown }
  if (typeof rawEmail !== 'string' || typeof rawCode !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Email y código son obligatorios' })
  }
  const email = rawEmail.trim().toLowerCase()
  const code = rawCode.trim()
  if (email.length > 254 || !EMAIL_RE.test(email) || !CODE_RE.test(code)) {
    throw createError({ statusCode: 400, statusMessage: 'Email o código con formato inválido' })
  }

  const pepper = process.env.SUPABASE_SERVICE_KEY
  if (!pepper) {
    console.error('[verify-otp] Falta SUPABASE_SERVICE_KEY (pepper del OTP)')
    throw createError({ statusCode: 500, statusMessage: 'Server misconfigured' })
  }

  const invalid = () => createError({ statusCode: 401, statusMessage: 'Código incorrecto' })

  const { data: initial, error: fetchError } = await supabase
    .from('otp_codes')
    .select('code, expires_at, attempts')
    .eq('email', email)
    .maybeSingle()

  if (fetchError) {
    throw createError({ statusCode: 503, statusMessage: 'Verificación no disponible' })
  }
  if (!initial) throw invalid()

  let row = initial as OtpRow
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await supabase.from('otp_codes').delete().eq('email', email).eq('code', row.code)
    throw createError({ statusCode: 410, statusMessage: 'Código expirado' })
  }

  // Reserva de intento: UPDATE condicionado al valor leído (compare-and-set) con lt(MAX).
  // Solo una petición puede pasar de N a N+1; las demás releen y reintentan. Así cada
  // intento cuenta exactamente una vez y el valor usado es el devuelto por la base.
  let attempts: number | null = null
  for (let i = 0; i < CAS_RETRIES && attempts === null; i++) {
    const current = Number(row.attempts ?? 0)
    if (current >= MAX_ATTEMPTS) {
      // El código queda agotado hasta caducar o hasta que se pida uno nuevo (send-otp).
      throw createError({ statusCode: 429, statusMessage: 'Código invalidado por intentos excesivos. Solicita uno nuevo.' })
    }

    const { data: bumped, error: updateError } = await supabase
      .from('otp_codes')
      .update({ attempts: current + 1 })
      .eq('email', email)
      .eq('code', row.code)
      .eq('attempts', current)
      .lt('attempts', MAX_ATTEMPTS)
      .select('attempts')
      .maybeSingle()

    if (updateError) {
      throw createError({ statusCode: 503, statusMessage: 'Verificación no disponible' })
    }
    if (bumped) {
      attempts = Number((bumped as { attempts: number }).attempts)
      break
    }

    // Otra petición se adelantó: releer y reintentar con el valor actual.
    const { data: fresh } = await supabase
      .from('otp_codes')
      .select('code, expires_at, attempts')
      .eq('email', email)
      .maybeSingle()
    if (!fresh || (fresh as OtpRow).code !== row.code) throw invalid()
    row = fresh as OtpRow
  }

  if (attempts === null) {
    throw createError({ statusCode: 429, statusMessage: 'Demasiados intentos simultáneos. Intenta de nuevo.' })
  }

  const hashedInput = hashCode(code, pepper)
  if (!safeHexEqual(hashedInput, row.code)) throw invalid()

  // Consumo atómico del código: solo quien borra la fila (1 fila afectada) crea sesión.
  const { data: consumed, error: consumeError } = await supabase
    .from('otp_codes')
    .delete()
    .eq('email', email)
    .eq('code', row.code)
    .select('email')

  if (consumeError) {
    throw createError({ statusCode: 503, statusMessage: 'Verificación no disponible' })
  }
  if (!Array.isArray(consumed) || consumed.length !== 1) throw invalid()

  const sessionToken = crypto.randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
  const userAgent = (getHeader(event, 'user-agent') || '').slice(0, 512)
  const ipAddress = (getHeader(event, 'x-vercel-forwarded-for') || '').split(',')[0].trim().slice(0, 64)

  const { error: sessionError } = await supabase.from('founder_sessions').insert({
    founder_email: email,
    token: sessionToken,
    user_agent: userAgent,
    ip_address: ipAddress,
    expires_at: expiresAt
  })
  if (sessionError) {
    console.error('[verify-otp] session insert failed:', sessionError.message)
    throw createError({ statusCode: 500, statusMessage: 'No se pudo crear la sesión' })
  }

  setCookie(event, 'facto_founder_token', sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60,
    path: '/'
  })

  return { verified: true, email }
})
