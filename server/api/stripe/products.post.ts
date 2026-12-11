import { $fetch } from 'ofetch'
import { requireMethod } from '~/server/utils/secretGuard'
import { supabase } from '~/server/lib/supabase'

// El fundador consulta SUS productos con SU propia clave al conectar Stripe (flujo de alta, sin sesión).
// No se guarda ni se registra la clave. Para que no sirva de oráculo masivo de claves ajenas:
// formato estricto, límite persistente por IP y errores genéricos.
const KEY_RE = /^(sk|rk)_(live|test)_[A-Za-z0-9]{10,200}$/
const WINDOW_SECONDS = 60 * 60
const MAX_PER_WINDOW = 20

function clientIp(event: any): string {
  const vercelIp = getHeader(event, 'x-vercel-forwarded-for')?.split(',')[0]?.trim()
  if (vercelIp) return vercelIp
  return event?.node?.req?.socket?.remoteAddress || 'unknown'
}

/** Límite persistente (misma RPC que OTP/Hunt): funciona entre instancias serverless. */
async function overLimit(ip: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('consume_hunt_rate_limit', {
    p_bucket_key: `ip:${ip}`,
    p_action: 'stripe_products',
    p_limit: MAX_PER_WINDOW,
    p_window_seconds: WINDOW_SECONDS
  })
  if (error) {
    console.error('[stripe/products] rate limit unavailable:', error.message)
    throw createError({ statusCode: 503, statusMessage: 'Servicio temporalmente no disponible' })
  }
  return data !== true
}

export default defineEventHandler(async (event) => {
  requireMethod(event, ['POST'])

  if (await overLimit(clientIp(event))) {
    throw createError({ statusCode: 429, statusMessage: 'Demasiados intentos. Prueba más tarde.' })
  }

  const body = await readBody<{ apiKey?: unknown }>(event)
  const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : ''
  if (!KEY_RE.test(apiKey)) return { products: [] }

  try {
    const res = await $fetch<any>('https://api.stripe.com/v1/products?active=true&limit=100', {
      headers: { Authorization: `Bearer ${apiKey}` }
    })
    return {
      products: (res.data || []).map((p: any) => ({
        id: p.id,
        name: p.name
      }))
    }
  } catch {
    return { error: 'Clave de API inválida o sin permisos' }
  }
})
