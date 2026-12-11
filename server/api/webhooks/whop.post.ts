import crypto from 'node:crypto'
import { whopService } from '~/server/services/whop'
import { adsService } from '~/modules/ads/server/services/ads'
import { sendAdSetupConfirmationEmail } from '~/modules/ads/server/services/adEmail'
import { resolveCheckoutSlot, resolveWebhookPaidPrice } from '~/modules/ads/server/services/whopPayment'

const TIMESTAMP_TOLERANCE_SECONDS = 5 * 60
const DEDUPE_TTL_MS = 10 * 60 * 1000
const EMAIL_RE = /^[^\s,;<>"'@]+@[^\s,;<>"'@]+\.[^\s,;<>"'@]+$/

// Dedupe por webhook-id EN MEMORIA (mejora parcial): se pierde al reiniciar y no se comparte entre instancias.
// Falta una tabla persistente (p. ej. whop_webhook_events con PK en webhook_id) para un dedupe real; requiere migración SQL.
const seenWebhookIds = new Map<string, number>()

function pruneSeenWebhookIds(now: number) {
  for (const [id, expiresAt] of seenWebhookIds) {
    if (expiresAt <= now) seenWebhookIds.delete(id)
  }
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb)
}

function isValidEmail(email: string): boolean {
  return email.length <= 254 && EMAIL_RE.test(email)
}

async function handleWhopEvent(payload: any) {
  const eventType = payload.type || payload.action || payload.event || ''

  // Solo pagos confirmados activan membresía (payment.created aún no está cobrado).
  if (eventType === 'payment.succeeded') {
    const data = payload.data || {}
    const email = String(
      data.member?.user?.email
      || data.user?.email
      || data.member?.email
      || data.customer?.email
      || data.email
      || ''
    ).trim().toLowerCase()

    const id = data.member?.user?.id
      || data.user?.id
      || data.user_id
      || data.member?.id
      || data.customer?.id
      || data.id
      || `usr_${Date.now()}`

    const membershipId = data.id
      || data.payment_id
      || data.membership?.id
      || data.member?.id
      || `pay_${Date.now()}`

    // El token de setup solo sale de metadata fijada por el servidor al crear el checkout.
    // Nunca de custom_fields (lo escribe el comprador).
    const setupToken = data.metadata?.setup_token
      || data.checkout_configuration?.metadata?.setup_token
      || data.membership?.metadata?.setup_token
      || data.payment?.metadata?.setup_token
      || ''

    // Compra de "ad-free" (sin anuncio): su token ad_free_ se guarda para que ad-free-verify lo reconozca.
    const isAdFree = data.metadata?.type === 'ad_free'
      && typeof data.metadata?.token === 'string'
      && data.metadata.token.startsWith('ad_free_')

    const customToken = isAdFree ? data.metadata.token : setupToken

    if (!customToken) {
      console.warn('[Whop Webhook] Pago sin token en metadata; no se crea membresía')
      return
    }

    if (!isValidEmail(email)) {
      console.warn('[Whop Webhook] Correo inválido o ausente; no se crea membresía ni se envía correo')
      return
    }

    // Puesto: el fija el checkout del servidor. Monto: lo confirmado por Whop (metadata solo como respaldo).
    const slot = isAdFree ? null : resolveCheckoutSlot(data)
    const paidPrice = isAdFree ? null : resolveWebhookPaidPrice(data)

    // Si la inserción falla se lanza error: Whop reintenta y el webhook-id se libera del dedupe.
    const { error: activateError } = await whopService.activateMembership({ id, email }, membershipId, customToken, slot, paidPrice)
    if (activateError) {
      throw new Error('activateMembership failed: ' + activateError.message)
    }

    if (isAdFree) return

    if (!slot || !paidPrice) {
      console.warn('[Whop Webhook] Pago sin puesto o monto verificable; no se envía correo de setup')
      return
    }

    try {
      const siteUrl = process.env.NUXT_PUBLIC_SITE_URL || 'https://www.factosaas.com'
      const normalizedUrl = siteUrl.startsWith('http')
        ? siteUrl
        : (siteUrl.includes('localhost') ? `http://${siteUrl}` : `https://${siteUrl}`)
      const setupUrl = `${normalizedUrl}/?ad_setup=true&slot=${slot}&token=${encodeURIComponent(setupToken)}`

      await sendAdSetupConfirmationEmail({
        to: email,
        slot,
        setupUrl,
        price: paidPrice
      })
    } catch (mailErr) {
      console.error('[Whop Webhook] Failed to send setup confirmation email:', mailErr)
    }
  }

  // Reembolso o contracargo: el anuncio pagado con ese pago deja de estar activo.
  if (/^(payment\.refunded|refund\.(created|updated)|dispute\.(created|updated))$/.test(eventType)) {
    const data = payload.data || {}
    const ids = [data.id, data.payment_id, data.payment?.id, data.membership?.id, data.membership_id]
      .filter((v: unknown): v is string => typeof v === 'string' && v.length > 0)
    if (ids.length > 0) {
      await adsService.deactivateAdByMembershipId(ids)
      await whopService.markMembershipsInactiveByWhopIds(ids)
    }
  }

  if (payload.type === 'membership.deactivated') {
    const { data: membership } = payload
    const userId = membership?.user?.id || membership?.user_id || membership?.member?.id

    if (userId) {
      await whopService.deactivateMembership(userId)
    }
    // Los anuncios guardan el id de pago o de membresía: se desactivan todos los ligados a esta cancelación
    const adMembershipIds = await whopService.getWhopMembershipIdsForCancel(membership?.id, userId)
    if (adMembershipIds.length > 0) {
      await adsService.deactivateAdByMembershipId(adMembershipIds)
    }
  }
}

export default defineEventHandler(async (event) => {
  const body = await readRawBody(event) ?? ''
  const headers = getHeaders(event) as Record<string, string>
  const secret = process.env.WHOP_WEBHOOK_SECRET?.trim() || ''

  if (!secret) {
    throw createError({ statusCode: 500, statusMessage: 'WHOP_WEBHOOK_SECRET is missing' })
  }

  const webhookId = headers['webhook-id'] || headers['svix-id'] || ''
  const webhookTimestamp = headers['webhook-timestamp'] || headers['svix-timestamp'] || ''
  const webhookSignature = headers['webhook-signature'] || headers['svix-signature'] || ''

  let payload: any

  try {
    if (!webhookId || !/^\d+$/.test(webhookTimestamp) || !webhookSignature) {
      throw new Error('missing or malformed webhook headers')
    }

    // Frescura: rechaza timestamps fuera de ±5 min (anti-replay)
    const nowSec = Math.floor(Date.now() / 1000)
    if (Math.abs(nowSec - Number(webhookTimestamp)) > TIMESTAMP_TOLERANCE_SECONDS) {
      throw new Error('webhook timestamp outside tolerance')
    }

    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${webhookId}.${webhookTimestamp}.${body}`)
      .digest('base64')

    // Solo firmas con prefijo v1, y comparación en tiempo constante
    const valid = webhookSignature
      .split(' ')
      .filter(s => s.startsWith('v1,'))
      .some(s => safeEqual(s.slice(3), expected))

    if (!valid) {
      throw new Error('HMAC signature mismatch')
    }

    payload = JSON.parse(body)
  } catch (err: any) {
    console.error('[Whop Webhook] Signature verification failed:', err.message)
    throw createError({ statusCode: 401, statusMessage: 'Invalid webhook signature' })
  }

  // Dedupe por webhook-id (solo tras verificar la firma, para que nadie envenene ids ajenos)
  const now = Date.now()
  pruneSeenWebhookIds(now)
  if (seenWebhookIds.has(webhookId)) {
    return { ok: true, duplicate: true }
  }
  seenWebhookIds.set(webhookId, now + DEDUPE_TTL_MS)

  try {
    await handleWhopEvent(payload)
  } catch (err) {
    seenWebhookIds.delete(webhookId)
    throw err
  }

  return { ok: true }
})
