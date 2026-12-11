import type { AdSetupPayload } from '../../../types'
import { whopService } from '~/server/services/whop'
import { adsService } from '~/modules/ads/server/services/ads'
import { authService } from '~/server/services/auth'
import { getAdSlotNextPrice } from '../../../const/slots'
import { checkPaidBid, isLegacyMembership, resolveSetupSlot } from '~/modules/ads/server/services/whopPayment'
import { AdSlotBelowMinBidError } from '~/modules/ads/server/services/ads'
import { NotifierOrchestrator } from '~/modules/notifier/server/services/notifier.orchestrator'

export default defineEventHandler(async (event) => {
  const body = await readBody<AdSetupPayload>(event)

  // 0. El token es obligatorio: el correo solo no acredita un pago. Nada de contraseña del cliente.
  if (!body || typeof body.token !== 'string' || !body.token || !body.name || !body.url) {
    throw createError({ statusCode: 400, statusMessage: 'Missing required fields' })
  }

  // 1. Membresía de pago verificada por el webhook, de un solo uso
  const membership = await whopService.getActiveUnusedMembershipById(body.token)
  if (!membership) {
    const existing = await whopService.getMembershipById(body.token)
    if (existing && existing.used) {
      throw createError({ statusCode: 409, statusMessage: 'Este cupo ya fue configurado con éxito y el token fue consumido.' })
    }
    throw createError({ statusCode: 403, statusMessage: 'Token inválido o expirado.' })
  }

  // Las compras ad-free (ids ad_free_) no dan derecho a un puesto
  if (membership.id.startsWith('ad_free_')) {
    throw createError({ statusCode: 403, statusMessage: 'Token inválido o expirado.' })
  }

  // Tokens de compras anteriores a la actualización no tienen puesto ni monto verificados
  if (isLegacyMembership(membership)) {
    console.warn('[AdsSetup] Token anterior a la actualización sin puesto/monto:', membership.id)
    throw createError({ statusCode: 409, statusMessage: 'Compra anterior a la actualización, contacta soporte.' })
  }

  // 2b. El puesto es el comprado (membership.slot). body.position solo se tolera si coincide.
  const slotResult = resolveSetupSlot(membership, body.position)
  if (!slotResult.ok) {
    throw createError({ statusCode: slotResult.statusCode, statusMessage: slotResult.message })
  }
  const slotNumber = slotResult.slot

  // 3. El correo debe coincidir con el del pago. Sin correo verificado en el pago, no hay setup.
  const paidEmail = (membership.email || '').trim().toLowerCase()
  const clientEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!paidEmail) {
    throw createError({ statusCode: 403, statusMessage: 'El pago no tiene un correo verificado.' })
  }
  if (clientEmail !== paidEmail) {
    throw createError({ statusCode: 403, statusMessage: 'El correo proporcionado no coincide con el correo verificado del pago.' })
  }
  const targetEmail = paidEmail

  // 4. Usuario: contraseña generada en el servidor. Un usuario existente solo se devuelve con la membresía verificada.
  let userId: string
  try {
    const user = await authService.getOrCreateUser(targetEmail, { verifiedOwnership: true })
    userId = user.id
  } catch (error: any) {
    throw createError({ statusCode: 500, statusMessage: 'Error associating user account: ' + error.message })
  }

  // 5. Precio = lo realmente pagado. Debe alcanzar la puja mínima ACTUAL del puesto (409 si alguien pujó más).
  const slots = await adsService.getAuctionSlots()
  const targetSlot = slots.find(s => s.position === slotNumber) ?? null
  const bid = checkPaidBid(slotNumber, membership.paid_price, targetSlot)
  if (!bid.ok) {
    throw createError({ statusCode: bid.statusCode, statusMessage: bid.message })
  }
  const price = bid.price

  // 6. Consumir el token ANTES de crear el anuncio. UPDATE condicional: solo una petición gana.
  const wasMarked = await whopService.markMembershipAsUsed(membership.id)
  if (!wasMarked) {
    throw createError({ statusCode: 409, statusMessage: 'Este token ya ha sido utilizado para configurar un anuncio.' })
  }

  // 7. Crear / asignar anuncio al slot. Si falla, se revierte el token.
  let adData
  try {
    let cleanUrl = String(body.url || '').trim()
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = `https://${cleanUrl}`
    }

    adData = await adsService.claimSlot({
      position: slotNumber,
      name: body.name,
      description: body.description || '',
      url: cleanUrl,
      image_url: body.image_url || '',
      price,
      enforceMinBid: true,
      email: targetEmail,
      user_id: userId,
      whop_membership_id: membership.whop_membership_id
    })
  } catch (error: any) {
    await whopService.unmarkMembershipAsUsed(membership.id)
    if (error instanceof AdSlotBelowMinBidError) {
      throw createError({ statusCode: 409, statusMessage: error.message })
    }
    throw createError({ statusCode: 500, statusMessage: error.message })
  }

  // 8. FOMO en el canal de Telegram (no bloqueante; solo compras reales, nunca el email)
  if (adData?.id) {
    try {
      new NotifierOrchestrator().notifyAdSlotTakenReactive({
        adId: String(adData.id),
        position: slotNumber,
        price,
        nextPrice: getAdSlotNextPrice(slotNumber, price),
        wasOutbid: Boolean(targetSlot && !targetSlot.isAvailable),
        adName: adData.name || body.name,
        isPublic: adData.is_active !== false
      }).catch(e => console.error('[AdsSetup] Error notifying Telegram channel:', e))
    } catch (e) {
      console.error('[AdsSetup] Error creating notifier:', e)
    }
  }

  return { ok: true, ad: adData }
})
