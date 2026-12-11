import { allowFakeProviderKeys } from '../utils/fake-provider-keys'
import type { PaymentProviderService, ProviderValidationResult } from '~/modules/add-saas/types'
import { convertToUsd } from '~/server/utils/currency'
import { classifyMercadoPagoError, collectMercadoPagoPages } from '~/modules/add-saas/utils/mp-pagination'

// Cualquier error HTTP o de red se propaga: nunca se devuelve una lista parcial o vacía que
// pueda convertirse en un MRR 0 válido.
function fetchAllMP(baseUrl: string, headers: Record<string, string>): Promise<any[]> {
  return collectMercadoPagoPages(async (offset, limit) => {
    const sep = baseUrl.includes('?') ? '&' : '?'
    return await $fetch<any>(`${baseUrl}${sep}limit=${limit}&offset=${offset}`, { headers })
  })
}

export const mercadopagoService: PaymentProviderService = {
  async validate(apiKey: string): Promise<ProviderValidationResult> {
    return this.getMrr(apiKey)
  },

  async getMrr(apiKey: string): Promise<ProviderValidationResult> {
    if (apiKey === 'APP_USR_TEST_FACTO' && allowFakeProviderKeys()) return { valid: true, mrr: 8400, currency: 'USD' }

    try {
      const headers = { Authorization: `Bearer ${apiKey}` }
      const results = await fetchAllMP(
        'https://api.mercadopago.com/preapproval/search?status=authorized',
        headers
      )

      let mrr = 0
      for (const r of results) {
        mrr += await convertToUsd(r.auto_recurring?.transaction_amount || 0, r.auto_recurring?.currency_id || 'USD')
      }
 
      return { valid: true, mrr: Math.round(mrr), currency: 'USD' }
    } catch (e: unknown) {
      return { valid: false, mrr: null, currency: 'USD', error: classifyMercadoPagoError(e) }
    }
  },
 
  async getHistory(apiKey: string): Promise<any> {
    if (apiKey === 'APP_USR_TEST_FACTO' && allowFakeProviderKeys()) {
      const nowSec = Math.floor(Date.now() / 1000)
      const daySec = 24 * 60 * 60
 
      const subscriptions = [
        { created: nowSec - 45 * daySec, status: 'authorized', canceledAt: null, mrr: 2400 },
        { created: nowSec - 30 * daySec, status: 'authorized', canceledAt: null, mrr: 3000 },
        { created: nowSec - 20 * daySec, status: 'cancelled', canceledAt: nowSec - 5 * daySec, mrr: 1500 },
        { created: nowSec - 10 * daySec, status: 'authorized', canceledAt: null, mrr: 3000 }
      ]
 
      const charges = [
        { amount: 2400, created: nowSec - 40 * daySec },
        { amount: 3000, created: nowSec - 28 * daySec },
        { amount: 1500, created: nowSec - 18 * daySec },
        { amount: 2400, created: nowSec - 10 * daySec },
        { amount: 3000, created: nowSec - 8 * daySec },
        { amount: 3000, created: nowSec - 2 * daySec }
      ]
 
      return { subscriptions, charges }
    }
 
    try {
      const headers = { Authorization: `Bearer ${apiKey}` }
      const [subsData, paymentsData] = await Promise.all([
        fetchAllMP('https://api.mercadopago.com/preapproval/search', headers),
        fetchAllMP('https://api.mercadopago.com/v1/payments/search?status=approved', headers)
      ])
 
      const subscriptions = await Promise.all(subsData.map(async (s: any) => {
        let canceledAt = s.status === 'cancelled' && s.last_modified ? Math.floor(Date.parse(s.last_modified) / 1000) : null
        if (!canceledAt && s.status !== 'authorized') {
          canceledAt = s.date_created ? Math.floor(Date.parse(s.date_created) / 1000) : Math.floor(Date.now() / 1000)
        }
        return {
          created: s.date_created ? Math.floor(Date.parse(s.date_created) / 1000) : Math.floor(Date.now() / 1000),
          status: s.status,
          canceledAt,
          mrr: await convertToUsd(s.auto_recurring?.transaction_amount || 0, s.auto_recurring?.currency_id || 'USD')
        }
      }))
 
      const charges = await Promise.all(paymentsData.map(async (p: any) => ({
        amount: await convertToUsd(p.transaction_amount || 0, p.currency_id || 'USD'),
        created: p.date_approved ? Math.floor(Date.parse(p.date_approved) / 1000) : Math.floor(Date.now() / 1000)
      })))
 
      return { subscriptions, charges }
    } catch {
      return null
    }
  },
}
