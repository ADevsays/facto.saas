import { whopService } from '~/server/services/whop'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const token = typeof query.token === 'string' ? query.token.trim() : ''
  const email = typeof query.email === 'string' ? query.email.trim().toLowerCase() : ''

  // Solo se acepta el token del enlace de setup: el correo por sí solo no acredita un pago.
  if (!token) {
    throw createError({ statusCode: 400, statusMessage: 'Token is required' })
  }

  const membership = await whopService.getActiveUnusedMembershipById(token)
  if (!membership) {
    const existing = await whopService.getMembershipById(token)
    if (existing && existing.used) {
      throw createError({ statusCode: 409, statusMessage: '¡Este cupo ya fue configurado con éxito y tu anuncio se encuentra activo en Facto!' })
    }
    throw createError({ statusCode: 404, statusMessage: 'No se encontró un pago activo para este token' })
  }

  if (email && (!membership.email || membership.email.trim().toLowerCase() !== email)) {
    throw createError({ statusCode: 403, statusMessage: 'El correo electrónico no coincide con el pago realizado.' })
  }

  // Nunca se devuelve la fila ni su id (es el token de setup), ni el correo del comprador.
  // Puesto y monto del pago: el formulario de setup usa el puesto comprado, no el de la URL.
  return { ok: true, exists: true, slot: Number(membership.slot) || null, paidPrice: Number(membership.paid_price) || null }
})
