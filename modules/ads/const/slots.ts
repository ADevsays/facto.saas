export const AD_SLOT_COUNT = 12
export const AD_SLOT_PAIRS = AD_SLOT_COUNT / 2
export const AD_BASE_PRICE_FIRST = 10
export const AD_BASE_PRICE_OTHER = 5
/** Tope superior de una puja en USD. */
export const AD_MAX_PRICE = 10000

/** Price needed to outbid an occupied slot (same rule as the auction UI). */
export function getAdSlotNextPrice(position: number, currentPrice: number): number {
  return Math.max(currentPrice + 1, getAdSlotBasePrice(position) + 1)
}

export function getAdSlotBasePrice(position: number): number {
  return position === 1 ? AD_BASE_PRICE_FIRST : AD_BASE_PRICE_OTHER
}

export interface AdSlotPriceState {
  isAvailable: boolean
  currentPrice: number
}

/**
 * Minimum bid accepted for a slot. Single source of truth for client and server:
 * free slot → base price; occupied slot → getAdSlotNextPrice(position, currentPrice).
 */
export function getAdSlotMinBid(position: number, state?: AdSlotPriceState | null): number {
  if (!state || state.isAvailable) return getAdSlotBasePrice(position)
  const current = Number(state.currentPrice)
  return getAdSlotNextPrice(position, Number.isFinite(current) && current > 0 ? current : getAdSlotBasePrice(position))
}

export type AdBidErrorCode = 'invalid_slot' | 'invalid_price' | 'price_below_min'

export type AdBidValidation =
  | { ok: true, position: number, price: number, minPrice: number }
  | { ok: false, code: AdBidErrorCode, position: number, minPrice: number }

/**
 * Entero seguro a partir de un number o de un string de solo dígitos.
 * Cualquier otra forma (decimales, notación exponencial, espacios, booleanos, arrays) devuelve null.
 */
export function parseStrictInt(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) ? raw : null
  if (typeof raw === 'string') {
    if (!/^\d+$/.test(raw)) return null
    const n = Number(raw)
    return Number.isSafeInteger(n) ? n : null
  }
  return null
}

/** Validates a bid (number or string of digits). Integer USD only, no silent rounding up, tope AD_MAX_PRICE. */
export function validateAdBid(rawPosition: unknown, rawPrice: unknown, state?: AdSlotPriceState | null): AdBidValidation {
  const position = parseStrictInt(rawPosition)
  if (position === null || position < 1 || position > AD_SLOT_COUNT) {
    return { ok: false, code: 'invalid_slot', position: position ?? 0, minPrice: 0 }
  }
  const minPrice = getAdSlotMinBid(position, state)
  if (rawPrice === undefined || rawPrice === null || rawPrice === '') {
    return { ok: true, position, price: minPrice, minPrice }
  }
  const price = parseStrictInt(rawPrice)
  if (price === null || price <= 0 || price > AD_MAX_PRICE) {
    return { ok: false, code: 'invalid_price', position, minPrice }
  }
  if (price < minPrice) return { ok: false, code: 'price_below_min', position, minPrice }
  return { ok: true, position, price, minPrice }
}
