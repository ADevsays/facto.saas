import { timingSafeEqual } from 'node:crypto'
import { triggerRankingMoveCheck } from '~/modules/notifier/server/services/ranking-move-notifier.service'
import { supabase } from '~/server/lib/supabase'
import type { PaymentProvider } from '~/modules/add-saas/types'
import { getProvider } from '../../services/provider.factory'
import { getFounderSessionEmail } from '~/modules/add-saas/server/utils/founder-guards'

function isCronRequest(header: string | undefined): boolean {
  const secret = process.env.CRON_SECRET
  if (!header || !secret) return false
  const received = Buffer.from(header, 'utf8')
  const expected = Buffer.from(`Bearer ${secret}`, 'utf8')
  return received.length === expected.length && timingSafeEqual(received, expected)
}

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, message: 'id is required' })

  // Solo el fundador dueño o el cron (Bearer CRON_SECRET) pueden refrescar el MRR.
  const cron = isCronRequest(getHeader(event, 'authorization'))
  const sessionEmail = cron
    ? null
    : await getFounderSessionEmail(getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token'))
  if (!cron && !sessionEmail) {
    throw createError({ statusCode: 401, message: 'Unauthorized' })
  }

  const { data: entry, error } = await supabase
    .from('saas_entries')
    .select('id, founder_email, mrr, currency, provider_key_encrypted, payment_providers ( slug )')
    .eq('id', id)
    .maybeSingle()

  if (error || !entry) throw createError({ statusCode: 404, message: 'SaaS not found' })
  if (!cron && (!entry.founder_email || entry.founder_email.trim().toLowerCase() !== sessionEmail)) {
    throw createError({ statusCode: 403, message: 'No tienes permiso para consultar esta startup' })
  }

  const providerSlug = (entry.payment_providers as unknown as { slug: string } | null)?.slug as PaymentProvider | undefined

  if (!providerSlug || !entry.provider_key_encrypted) {
    return { id: entry.id, mrr: entry.mrr, currency: entry.currency, status: 'no_provider' }
  }

  const apiKey = decryptProviderKey(entry.provider_key_encrypted)
  // MercadoPago por OAuth no guarda el access token (solo se verifica el MRR una vez en el callback).
  // El valor guardado es un marcador: no se puede refrescar, así que se conserva el MRR verificado.
  if (providerSlug === 'mercadopago' && apiKey === 'MERCADO_PAGO_OAUTH_TOKEN') {
    return { id: entry.id, mrr: entry.mrr, currency: entry.currency, status: 'no_refresh' }
  }
  const service = getProvider(providerSlug)
  const result = await service.getMrr(apiKey)

  if (!result.valid) {
    // Solo una clave rechazada por el proveedor anula el MRR. Errores transitorios (429, 5xx, red) lo conservan.
    if (result.error === 'invalid_key') {
      await supabase.from('saas_entries').update({ mrr: null }).eq('id', id)
      return { id, mrr: null, currency: entry.currency, status: 'key_expired' }
    }
    return { id, mrr: entry.mrr, currency: entry.currency, status: 'provider_error' }
  }

  await supabase
    .from('saas_entries')
    .update({ mrr: result.mrr, currency: result.currency })
    .eq('id', id)

  triggerRankingMoveCheck({ startupId: entry.id, oldMrr: entry.mrr, newMrr: result.mrr })

  return { id, mrr: result.mrr, currency: result.currency, status: 'ok' }
})
