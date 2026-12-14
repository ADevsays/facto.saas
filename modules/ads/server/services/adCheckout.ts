import type { AdSlot } from '../../types'
import { validateAdBid, type AdBidErrorCode } from '../../const/slots'

export type AdCheckoutErrorCode = AdBidErrorCode | 'slot_required' | 'checkout_unavailable'

/** Description of the one-time Whop plan for a header ad slot at a given price. Unique per slot and price. */
export function buildAdPlanDescription(slot: number, price: number): string {
  return `Puesto ${slot} En Facto - $${price}`
}

export class AdCheckoutError extends Error {
  constructor(
    public code: AdCheckoutErrorCode,
    public statusCode: number,
    message: string,
    public details: { slot?: number, price?: number, minPrice?: number } = {}
  ) {
    super(message)
  }
}

export interface WhopCheckoutClient {
  /** Returns the id of an existing one-time plan with exactly this price and description, if any. */
  findOneTimePlanId(price: number, description: string): Promise<string | undefined>
  /** Creates a checkout configuration; returns its purchase URL (or '' if Whop did not return one). */
  createCheckout(body: Record<string, any>): Promise<string>
}

export interface AdCheckoutDeps {
  getAuctionSlots: () => Promise<AdSlot[]>
  whop: WhopCheckoutClient | null
  accountId: string
  productId: string
  siteUrl: string
  uuid: () => string
  logError?: (msg: string, err: unknown) => void
}

export async function createAdCheckout(
  body: { slot?: unknown, price?: unknown, email?: string } | null | undefined,
  deps: AdCheckoutDeps
) {
  if (!body || body.slot === undefined || body.slot === null || body.slot === '') {
    throw new AdCheckoutError('slot_required', 400, 'El puesto (slot) es obligatorio. / Slot is required.')
  }

  const slots = await deps.getAuctionSlots()
  const position = Number(body.slot)
  const state = slots.find(s => s.position === position) ?? null
  const result = validateAdBid(body.slot, body.price, state)

  if (!result.ok) {
    const messages: Record<AdBidErrorCode, string> = {
      invalid_slot: `Puesto inválido (${String(body.slot)}).`,
      invalid_price: `Precio inválido (${String(body.price)}). Debe ser un número entero de USD.`,
      price_below_min: `La puja ($${String(body.price)} USD) es menor al mínimo ($${result.minPrice} USD) del puesto #${result.position}.`
    }
    throw new AdCheckoutError(result.code, 400, messages[result.code], {
      slot: result.position, price: Number(body.price), minPrice: result.minPrice
    })
  }

  const { position: slot, price } = result
  const setupToken = deps.uuid()
  const baseUrl = deps.siteUrl.startsWith('https://') ? deps.siteUrl : 'https://www.factosaas.com'
  const redirectUrl = `${baseUrl}/?ad_setup=true&slot=${slot}&price=${price}&token=${setupToken}`
  const metadata = { setup_token: setupToken, slot: String(slot), price: String(price), email: body.email || '' }

  let checkoutUrl = ''
  if (deps.whop) {
    try {
      // Reuse a plan only when price AND slot description match; otherwise create a hidden
      // one-time plan inline with the description for this slot and price.
      const description = buildAdPlanDescription(slot, price)
      const existingPlanId = await deps.whop.findOneTimePlanId(price, description).catch(() => undefined)
      const checkoutBody: Record<string, any> = { account_id: deps.accountId, redirect_url: redirectUrl, metadata }
      if (existingPlanId) {
        checkoutBody.plan_id = existingPlanId
      } else {
        checkoutBody.plan = {
          product_id: deps.productId,
          title: `Header Ad #${slot} ($${price})`,
          description,
          initial_price: price,
          currency: 'usd',
          plan_type: 'one_time',
          visibility: 'hidden',
          force_create_new_plan: false
        }
      }
      checkoutUrl = await deps.whop.createCheckout(checkoutBody)
    } catch (err) {
      deps.logError?.(`[Whop Checkout] slot=${slot} price=${price} failed`, err)
    }
  }

  if (!checkoutUrl) {
    throw new AdCheckoutError('checkout_unavailable', 502,
      `No fue posible generar el checkout de Whop para el puesto #${slot} ($${price} USD).`,
      { slot, price })
  }

  return { ok: true as const, checkoutUrl, slot, price, setupToken }
}
