import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { adsService } from '../../services/ads'
import { createAdCheckout, AdCheckoutError } from '../../services/adCheckout'

function resolveWhopApiKey(): string {
  const envVal = (process.env.WHOP_API_KEY || process.env.WHOP_APIKEY)?.trim()
  if (envVal) return envVal

  try {
    const envPath = path.resolve(process.cwd(), '.env')
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8')
      for (const line of content.split('\n')) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        const idx = trimmed.indexOf('=')
        if (idx !== -1) {
          const key = trimmed.slice(0, idx).trim()
          const val = trimmed.slice(idx + 1).trim()
          if (key === 'WHOP_API_KEY' || key === 'WHOP_APIKEY') {
            return val
          }
        }
      }
    }
  } catch {}

  return ''
}

export default defineEventHandler(async (event) => {
  const body = await readBody<Record<string, any>>(event)
  const config = useRuntimeConfig()
  const whopApiKey = resolveWhopApiKey()
  const accountId = (process.env.WHOP_ACCOUNT_ID || 'biz_LGcptk06n8Q82U').trim()
  const productId = (process.env.WHOP_PRODUCT_ID || 'prod_7A3GOWDazvmNj').trim()
  const headers = { Authorization: `Bearer ${whopApiKey}` }
  // Una sola petición a Whop por checkout: las búsquedas de plan comparten la misma promesa.
  let plansRequest: Promise<any> | null = null
  const listPlans = () => {
    if (!plansRequest) {
      plansRequest = $fetch<any>(`https://api.whop.com/api/v1/plans?account_id=${accountId}&product_id=${productId}`, { headers })
    }
    return plansRequest
  }

  try {
    return await createAdCheckout(body, {
      getAuctionSlots: () => adsService.getAuctionSlots(),
      accountId,
      productId,
      siteUrl: String(config.public.siteUrl || 'https://www.factosaas.com').trim(),
      uuid: () => crypto.randomUUID(),
      logError: (msg, err: any) => console.error(msg, err?.data || err?.message || err),
      whop: whopApiKey
        ? {
            async findOneTimePlanId(price, description) {
              const res = await listPlans()
              return res?.data?.find((p: any) => p.plan_type === 'one_time' && Number(p.initial_price) === price && typeof p.description === 'string' && p.description.trim() === description)?.id
            },
            async createCheckout(checkoutBody) {
              const res = await $fetch<any>('https://api.whop.com/api/v1/checkout_configurations', {
                method: 'POST',
                headers: { ...headers, 'Content-Type': 'application/json' },
                body: checkoutBody
              })
              return res?.purchase_url || ''
            }
          }
        : null
    })
  } catch (err) {
    if (err instanceof AdCheckoutError) {
      throw createError({ statusCode: err.statusCode, statusMessage: err.message, data: { code: err.code, ...err.details } })
    }
    throw err
  }
})
