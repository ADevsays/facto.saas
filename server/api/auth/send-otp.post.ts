import { supabase } from '~/server/lib/supabase'
import { sendFoundersReport } from '~/modules/leadmagnets/server/services/email'
import crypto from 'node:crypto'

const OTP_TTL_MS = 10 * 60 * 1000
const OTP_RESEND_COOLDOWN_MS = 60 * 1000
const EMAIL_MAX_LENGTH = 254
// Regex conservadora (sin % ni comodines). Dominio con etiquetas alfanuméricas y guiones internos.
const EMAIL_RE = /^[a-z0-9][a-z0-9._+-]{0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

function generateOtpCode(): string {
  return crypto.randomInt(0, 1000000).toString().padStart(6, '0')
}

/** Escapa comodines de LIKE/ILIKE (\\, %, _) para búsquedas por igualdad sin comodines. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, m => `\\${m}`)
}

function clientIp(event: any): string {
  const vercelIp = getHeader(event, 'x-vercel-forwarded-for')?.split(',')[0]?.trim()
  if (vercelIp) return vercelIp
  return event?.node?.req?.socket?.remoteAddress || 'unknown'
}

/** Consume una unidad del cubo de rate limit (RPC de hunt, misma tabla). Devuelve false si se excedió. */
async function consumeLimit(bucket: string, limit: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await supabase.rpc('consume_hunt_rate_limit', {
    p_bucket_key: bucket,
    p_action: 'otp_send',
    p_limit: limit,
    p_window_seconds: windowSeconds
  })
  if (error) {
    console.error('[send-otp] rate limit unavailable:', error.message)
    throw createError({ statusCode: 503, statusMessage: 'Servicio temporalmente no disponible' })
  }
  return data === true
}

function buildOtpEmailHtml(code: string): string {
  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#030305;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#E5E7EB;-webkit-font-smoothing:antialiased;">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#030305;padding:40px 20px;">
<tr><td align="center">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background-color:#12121A;border:1px solid rgba(255,255,255,0.05);border-radius:12px;overflow:hidden;margin:0 auto;">
<tr><td align="center" style="padding:40px 20px 20px 20px;border-bottom:1px solid rgba(255,255,255,0.05);">
<h1 style="margin:0;font-family:'Playfair Display',Georgia,serif;font-size:28px;font-weight:600;color:#FFFFFF;letter-spacing:0.02em;">Facto</h1>
</td></tr>
<tr><td style="padding:40px 30px;">
<h2 style="margin:0 0 20px 0;font-family:'Playfair Display',Georgia,serif;font-size:22px;font-weight:400;color:#FFFFFF;">Tu código de verificación</h2>
<p style="margin:0 0 20px 0;font-size:15px;line-height:1.6;color:#D1D5DB;font-weight:300;">Usa este código para verificar tu identidad como fundador. El código expira en 10 minutos.</p>
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
<tr><td align="center" style="padding:20px 0;">
<div style="display:inline-block;padding:18px 40px;background-color:rgba(0,212,255,0.08);border:2px solid rgba(0,212,255,0.3);border-radius:12px;font-family:'Inter',monospace;font-size:32px;font-weight:700;letter-spacing:0.3em;color:#00D4FF;">${code}</div>
</td></tr>
</table>
<p style="margin:20px 0 0 0;font-size:13px;line-height:1.6;color:#6B7280;font-weight:300;">Si no solicitaste este código, puedes ignorar este correo.</p>
</td></tr>
<tr><td align="center" style="padding:30px;background-color:#0A0A0F;border-top:1px solid rgba(255,255,255,0.05);">
<p style="margin:0 0 10px 0;font-size:12px;color:#6B7280;">© 2026 Facto. Todos los derechos reservados.</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
}

export default defineEventHandler(async (event) => {
  const body = await readBody<unknown>(event)
  if (!body || typeof body !== 'object') {
    throw createError({ statusCode: 400, statusMessage: 'Solicitud inválida' })
  }
  const { email: rawEmail, saasId: rawSaasId } = body as { email?: unknown; saasId?: unknown }

  if (typeof rawEmail !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Email inválido' })
  }
  const email = rawEmail.trim().toLowerCase()
  if (email.length === 0 || email.length > EMAIL_MAX_LENGTH || !EMAIL_RE.test(email)) {
    throw createError({ statusCode: 400, statusMessage: 'Email inválido' })
  }
  if (rawSaasId !== undefined && rawSaasId !== null && (typeof rawSaasId !== 'string' || rawSaasId.length > 100)) {
    throw createError({ statusCode: 400, statusMessage: 'saasId inválido' })
  }
  const saasId = typeof rawSaasId === 'string' && rawSaasId.length > 0 ? rawSaasId : undefined

  const pepper = process.env.SUPABASE_SERVICE_KEY
  if (!pepper) {
    console.error('[send-otp] Falta SUPABASE_SERVICE_KEY (pepper del OTP)')
    throw createError({ statusCode: 500, statusMessage: 'Server misconfigured' })
  }

  // Rate limit por IP (el IP se guarda hasheado). El cupo por correo se aplica más abajo, solo a correos
  // conocidos y sin error visible: así nadie puede agotar el cupo de otro ni deducir si su correo existe.
  const ipDigest = crypto.createHash('sha256').update(clientIp(event)).digest('hex')
  if (!(await consumeLimit(`otp:ip:${ipDigest}`, 20, 3600))) {
    throw createError({ statusCode: 429, statusMessage: 'Demasiados intentos. Intenta más tarde.' })
  }

  // Respuesta uniforme: no revela si el email pertenece a un fundador ni si hubo envío.
  const uniform = { sent: true }

  // Solo se envían códigos a correos conocidos: fundadores o compradores de anuncios en Whop.
  const likeEmail = escapeLike(email)
  // Fundadores, y anunciantes por el correo verificado de su pago en Whop (no por texto libre de un anuncio).
  const [founderRes, saasRes, whopRes] = await Promise.all([
    supabase.from('founders').select('id').eq('email', email).maybeSingle(),
    supabase.from('saas_entries').select('id').ilike('founder_email', likeEmail).limit(1),
    supabase.from('whop_memberships').select('id').ilike('email', likeEmail).limit(1)
  ])
  const exists = !!founderRes.data
    || (saasRes.data?.length ?? 0) > 0
    || (whopRes.data?.length ?? 0) > 0
  if (!exists) return uniform

  // Si se indica saasId, el correo debe ser el fundador de esa startup.
  if (saasId) {
    const { data: entry } = await supabase
      .from('saas_entries')
      .select('id, founder_email')
      .eq('id', saasId)
      .maybeSingle()

    const isFounder = !!entry?.founder_email && entry.founder_email.trim().toLowerCase() === email
    if (!isFounder) return uniform
  }

  // No reiniciar un código vigente: si el último se generó hace menos de 60 s, 429 sin tocar intentos.
  // Se comprueba después de la validación de fundador para no revelar si el correo existe.
  const { data: current } = await supabase
    .from('otp_codes')
    .select('expires_at')
    .eq('email', email)
    .maybeSingle()
  if (current?.expires_at) {
    const createdAt = new Date(current.expires_at).getTime() - OTP_TTL_MS
    // Misma respuesta que para un correo desconocido: el 429 revelaba que el correo existe.
    if (Date.now() - createdAt < OTP_RESEND_COOLDOWN_MS) return uniform
  }

  if (!(await consumeLimit(`otp:email:${crypto.createHash('sha256').update(email).digest('hex')}`, 5, 3600))) {
    return uniform
  }

  const code = generateOtpCode()
  const hashedCode = crypto.createHmac('sha256', pepper).update(code).digest('hex')
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString()

  await supabase.from('otp_codes').delete().eq('email', email)

  const { error: insertError } = await supabase
    .from('otp_codes')
    .insert({ email, code: hashedCode, expires_at: expiresAt, attempts: 0 })

  if (insertError) {
    console.error('[send-otp] insert failed:', insertError.message)
    throw createError({ statusCode: 500, statusMessage: 'No se pudo generar el código' })
  }

  // El envío no se espera antes de responder: si no, la latencia delata qué correos existen.
  // waitUntil mantiene viva la función en Vercel hasta que el correo sale.
  const sending = sendFoundersReport({
    to: email,
    subject: 'Tu código de verificación — Facto',
    html: buildOtpEmailHtml(code),
  }).catch((err) => {
    console.error('[send-otp] Email send failed:', (err as Error)?.message)
  })
  if (typeof (event as any).waitUntil === 'function') (event as any).waitUntil(sending)
  else await sending

  return uniform
})
