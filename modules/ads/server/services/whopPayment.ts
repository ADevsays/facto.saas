import { AD_SLOT_COUNT, getAdSlotMinBid, parseStrictInt, type AdSlotPriceState } from '../../const/slots'

/** Clave de conflicto del upsert: una fila por token de setup (= por pago). */
export const MEMBERSHIP_CONFLICT_KEY = 'id'

/** Entero positivo en USD a partir de number o string numérico. Nunca devuelve decimales ni valores <= 0. */
export function toPositiveAmount(raw: unknown): number | null {
  const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return null
  return Math.floor(n)
}

/**
 * Un importe de Whop en unidades decimales. Un entero >= 100 veces el precio esperado de metadata
 * se trata como centavos y se convierte a unidades; si el resultado no es positivo, no se usa.
 */
function normalizeWhopAmount(raw: unknown, expected: number | null): number | null {
  const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return null
  const units = expected !== null && Number.isInteger(n) && n >= 100 * expected ? Math.floor(n / 100) : Math.floor(n)
  return units > 0 ? units : null
}

/**
 * Monto realmente cobrado en USD. Se usa lo cobrado (total / usd_total), nunca el subtotal de lista:
 * un cupón del 100% deja total 0 y no debe valer como pago. Sin monto cobrado verificable → null
 * (el setup se rechaza). metadata.price solo sirve para detectar centavos, nunca como monto pagado.
 */
export function resolvePaidPrice(data: any, metadataPrice: unknown): number | null {
  const meta = toPositiveAmount(metadataPrice)
  const currency = typeof data?.currency === 'string' ? data.currency.trim().toLowerCase() : ''
  // En otra moneda solo vale usd_total (ya convertido por Whop)
  const candidates = currency && currency !== 'usd'
    ? [data?.usd_total]
    : [data?.total, data?.usd_total, data?.final_amount, data?.amount]
  for (const raw of candidates) {
    const amount = normalizeWhopAmount(raw, meta)
    if (amount !== null) return amount
  }
  return null
}

export function resolveWebhookPaidPrice(data: any): number | null {
  return resolvePaidPrice(
    data,
    data?.metadata?.price
      ?? data?.checkout_configuration?.metadata?.price
      ?? data?.membership?.metadata?.price
  )
}

/** Tokens anteriores a la actualización: sin puesto o monto verificados. */
export function isLegacyMembership(membership: { slot?: unknown, paid_price?: unknown }): boolean {
  return membership.slot == null || membership.paid_price == null
}

/** Puesto fijado por el checkout del servidor. Sin puesto válido no hay slot (nunca se asume el 1). */
export function resolveCheckoutSlot(data: any): number | null {
  const raw = data?.metadata?.slot
    ?? data?.checkout_configuration?.metadata?.slot
    ?? data?.membership?.metadata?.slot
  const n = parseStrictInt(raw)
  return n !== null && n >= 1 && n <= AD_SLOT_COUNT ? n : null
}

export type SetupSlotResult =
  | { ok: true, slot: number }
  | { ok: false, statusCode: number, message: string }

/** El puesto sale de la membresía pagada. body.position solo se tolera si coincide. */
export function resolveSetupSlot(membership: { slot?: unknown }, bodyPosition: unknown): SetupSlotResult {
  const slot = parseStrictInt(membership.slot)
  if (slot === null || slot < 1 || slot > AD_SLOT_COUNT) {
    return { ok: false, statusCode: 403, message: 'El pago no tiene un puesto verificado.' }
  }
  if (bodyPosition !== undefined && bodyPosition !== null && bodyPosition !== '') {
    if (parseStrictInt(bodyPosition) !== slot) {
      return { ok: false, statusCode: 403, message: 'El puesto no coincide con el que pagaste.' }
    }
  }
  return { ok: true, slot }
}

export type PaidBidResult =
  | { ok: true, price: number, minBid: number }
  | { ok: false, statusCode: number, message: string, minBid?: number }

/** El monto pagado debe alcanzar la puja mínima ACTUAL del puesto. */
export function checkPaidBid(slot: number, paidPrice: unknown, state?: AdSlotPriceState | null): PaidBidResult {
  const paid = toPositiveAmount(paidPrice)
  if (paid === null) {
    return { ok: false, statusCode: 403, message: 'El pago no tiene un monto verificado.' }
  }
  const minBid = getAdSlotMinBid(slot, state)
  if (paid < minBid) {
    return {
      ok: false,
      statusCode: 409,
      minBid,
      message: `Tu pago de $${paid} no alcanza la puja mínima actual de $${minBid} para el puesto ${slot}. Escríbenos para revisar tu caso.`
    }
  }
  return { ok: true, price: paid, minBid }
}

export function buildMembershipRecord(input: {
  customId?: string
  whopUserId: string
  membershipId: string
  email: string
  slot: number | null
  paidPrice: number | null
}) {
  const record: Record<string, any> = {
    whop_user_id: input.whopUserId,
    whop_membership_id: input.membershipId,
    email: input.email,
    status: 'active',
    used: false,
    slot: input.slot,
    paid_price: input.paidPrice
  }
  if (input.customId) record.id = input.customId
  return record
}
