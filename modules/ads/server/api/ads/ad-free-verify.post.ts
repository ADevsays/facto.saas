import { supabase } from '~/server/lib/supabase'

export default defineEventHandler(async (event) => {
  const body = await readBody<{ token?: unknown; email?: unknown }>(event)
  const token = typeof body?.token === 'string' ? body.token.trim() : ''
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''

  if (!token || !token.startsWith('ad_free_') || !email) {
    throw createError({ statusCode: 400, statusMessage: 'Token y correo son obligatorios' })
  }

  // Solo lectura: este endpoint nunca crea membresías con datos del cliente.
  // Una compra ad-free cuenta solo si el webhook verificado la dejó activa para ese correo.
  const { data, error } = await supabase
    .from('whop_memberships')
    .select('id')
    .eq('id', token)
    .eq('email', email)
    .eq('status', 'active')
    .maybeSingle()

  if (error) {
    console.error('[AdFree Verify] Error consultando la membresía:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'No fue posible verificar el pago. Intenta de nuevo.' })
  }

  return { ok: true, adFree: data !== null }
})
