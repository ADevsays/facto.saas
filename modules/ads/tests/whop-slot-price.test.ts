import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  MEMBERSHIP_CONFLICT_KEY,
  buildMembershipRecord,
  checkPaidBid,
  isLegacyMembership,
  resolveCheckoutSlot,
  resolvePaidPrice,
  resolveSetupSlot,
  resolveWebhookPaidPrice
} from '../server/services/whopPayment'

const occupied = (currentPrice: number) => ({ isAvailable: false, currentPrice })

describe('Puesto y precio ligados al pago (token de setup)', () => {
  it('un pago de $5 en el puesto 12 no puede reclamar el puesto 1', () => {
    assert.strictEqual(resolveCheckoutSlot({ metadata: { slot: '12' } }), 12)
    const membership = { slot: 12, paid_price: 5 }
    const hijack = resolveSetupSlot(membership, 1)
    assert.strictEqual(hijack.ok, false)
    if (!hijack.ok) assert.strictEqual(hijack.statusCode, 403)
    assert.deepStrictEqual(resolveSetupSlot(membership, undefined), { ok: true, slot: 12 })
    assert.deepStrictEqual(resolveSetupSlot(membership, '12'), { ok: true, slot: 12 })
  })

  it('sin puesto válido en el checkout no se asume el puesto 1', () => {
    assert.strictEqual(resolveCheckoutSlot({ metadata: {} }), null)
    assert.strictEqual(resolveCheckoutSlot({ metadata: { slot: '13' } }), null)
    assert.strictEqual(resolveSetupSlot({ slot: null, paid_price: 10 }, undefined).ok, false)
  })

  it('tokens anteriores sin slot o paid_price se detectan como legacy', () => {
    assert.strictEqual(isLegacyMembership({ slot: null, paid_price: 10 }), true)
    assert.strictEqual(isLegacyMembership({ slot: 3, paid_price: null }), true)
    assert.strictEqual(isLegacyMembership({ slot: 3, paid_price: 5 }), false)
  })

  it('segunda compra del mismo comprador crea su propia fila; un reenvío es idempotente', () => {
    assert.strictEqual(MEMBERSHIP_CONFLICT_KEY, 'id')
    const base = { whopUserId: 'usr_1', membershipId: 'pay_1', email: 'a@b.co', slot: 1, paidPrice: 10 }
    const first = buildMembershipRecord({ ...base, customId: 'tok-1' })
    const second = buildMembershipRecord({ ...base, membershipId: 'pay_2', customId: 'tok-2', paidPrice: 11 })
    const replay = buildMembershipRecord({ ...base, customId: 'tok-1' })
    assert.notStrictEqual(first.id, second.id)
    assert.strictEqual(second.paid_price, 11)
    assert.strictEqual(replay.id, first.id)
  })

  it('usa lo realmente cobrado (total), nunca el subtotal de lista', () => {
    assert.strictEqual(resolvePaidPrice({ subtotal: 11, total: 12.5 }, 15), 12)
    assert.strictEqual(resolvePaidPrice({ total: 11 }, 15), 11)
    assert.strictEqual(resolveWebhookPaidPrice({ total: 11, metadata: { price: '30' } }), 11)
    assert.strictEqual(resolvePaidPrice({ total: 6.9 }, 5), 6)
  })

  it('cupón del 100%: subtotal de lista con total 0 no cuenta como pago', () => {
    assert.strictEqual(resolvePaidPrice({ subtotal: 500, total: 0 }, 500), null)
    assert.strictEqual(resolveWebhookPaidPrice({ subtotal: 500, total: 0, metadata: { price: '500' } }), null)
  })

  it('otra moneda: solo vale usd_total', () => {
    assert.strictEqual(resolvePaidPrice({ currency: 'cop', total: 10 }, 10), null)
    assert.strictEqual(resolvePaidPrice({ currency: 'cop', total: 40000, usd_total: 10 }, 10), 10)
  })

  it('detecta centavos (entero >= 100 veces el precio de metadata) y los convierte', () => {
    assert.strictEqual(resolvePaidPrice({ total: 1100 }, 10), 11)
    assert.strictEqual(resolvePaidPrice({ total: 1100 }, 15), 1100)
    assert.strictEqual(resolvePaidPrice({ total: 1500 }, 15), 15)
  })

  it('metadata.price nunca se usa como monto pagado', () => {
    assert.strictEqual(resolvePaidPrice({}, 7), null)
    assert.strictEqual(resolvePaidPrice({}, undefined), null)
    assert.strictEqual(resolvePaidPrice({ amount: 5 }, 25), 5)
    assert.strictEqual(resolvePaidPrice({ subtotal: 0, total: 0 }, 9), null)
  })

  it('el monto pagado debe alcanzar la puja mínima actual del puesto', () => {
    assert.deepStrictEqual(checkPaidBid(1, 11, occupied(10)), { ok: true, price: 11, minBid: 11 })
    const outbid = checkPaidBid(1, 10, occupied(10))
    assert.strictEqual(outbid.ok, false)
    if (!outbid.ok) {
      assert.strictEqual(outbid.statusCode, 409)
      assert.strictEqual(outbid.minBid, 11)
    }
    assert.strictEqual(checkPaidBid(12, 5, null).ok, true)
    assert.strictEqual(checkPaidBid(1, 5, null).ok, false)
    assert.strictEqual(checkPaidBid(3, null, null).ok, false)
  })
})
