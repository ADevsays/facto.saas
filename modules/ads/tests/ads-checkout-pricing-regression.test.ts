import { describe, it } from 'node:test'
import assert from 'node:assert'
import { AD_SLOT_COUNT, getAdSlotBasePrice, getAdSlotMinBid, validateAdBid } from '../const/slots'
import { createAdCheckout, AdCheckoutError, buildAdPlanDescription, type AdCheckoutDeps } from '../server/services/adCheckout'
import type { AdSlot } from '../types'
import es from '../locales/es.json'
import en from '../locales/en.json'

function slotsWith(occupied: Record<number, number>): AdSlot[] {
  const list: AdSlot[] = []
  for (let pos = 1; pos <= AD_SLOT_COUNT; pos++) {
    const base = getAdSlotBasePrice(pos)
    const price = occupied[pos]
    list.push(price !== undefined
      ? { position: pos, ad: { id: `ad-${pos}` } as any, currentPrice: price, nextPrice: Math.max(price + 1, base + 1), isAvailable: false }
      : { position: pos, ad: null, currentPrice: base, nextPrice: base, isAvailable: true })
  }
  return list
}

function makeDeps(slots: AdSlot[], opts: { existingPlans?: number[], whopFails?: boolean } = {}) {
  const calls: Record<string, any>[] = []
  const lookups: { price: number, description: string }[] = []
  const deps: AdCheckoutDeps = {
    getAuctionSlots: async () => slots,
    accountId: 'biz_test',
    productId: 'prod_test',
    siteUrl: 'https://www.factosaas.com',
    uuid: () => 'token-1',
    whop: {
      async findOneTimePlanId(price, description) {
        lookups.push({ price, description })
        return opts.existingPlans?.includes(price) ? `plan_${price}` : undefined
      },
      async createCheckout(body) {
        calls.push(body)
        if (opts.whopFails) throw new Error('whop down')
        return `https://whop.com/checkout/${body.plan_id ?? 'inline'}`
      }
    }
  }
  return { deps, calls, lookups }
}

// Production state (ads table, 2026-11-26): #1 occupied at $10 via description meta.
const PROD_LIKE = slotsWith({ 1: 10, 2: 1, 3: 50, 5: 52, 6: 1, 7: 51, 10: 52 })

async function rejects(p: Promise<unknown>, code: string, minPrice?: number) {
  await assert.rejects(p, (err: any) => {
    assert.ok(err instanceof AdCheckoutError)
    assert.strictEqual(err.code, code)
    if (minPrice !== undefined) assert.strictEqual(err.details.minPrice, minPrice)
    return true
  })
}

describe('Ads checkout pricing regression (shared client/server rule)', () => {
  it('#1 occupied at $10 → min bid 11 on client and server', () => {
    assert.strictEqual(getAdSlotMinBid(1, PROD_LIKE[0]), 11)
  })

  it('#1 with $11 generates a checkout (the reported bug)', async () => {
    const { deps, calls } = makeDeps(PROD_LIKE)
    const res = await createAdCheckout({ slot: 1, price: 11 }, deps)
    assert.strictEqual(res.price, 11)
    assert.strictEqual(res.slot, 1)
    assert.ok(res.checkoutUrl)
    assert.strictEqual(calls[0].plan.initial_price, 11)
  })

  it('#1 with $11 sent as a string still works', async () => {
    const { deps } = makeDeps(PROD_LIKE)
    const res = await createAdCheckout({ slot: '1', price: '11' }, deps)
    assert.strictEqual(res.price, 11)
  })

  it('#1 free at exact base price ($10) generates a checkout', async () => {
    const { deps } = makeDeps(slotsWith({}))
    const res = await createAdCheckout({ slot: 1, price: getAdSlotBasePrice(1) }, deps)
    assert.strictEqual(res.price, 10)
  })

  it('#1 below minimum is rejected with a clear code (free and occupied)', async () => {
    await rejects(createAdCheckout({ slot: 1, price: 9 }, makeDeps(slotsWith({})).deps), 'price_below_min', 10)
    await rejects(createAdCheckout({ slot: 1, price: 10 }, makeDeps(PROD_LIKE).deps), 'price_below_min', 11)
  })

  it('occupied slot: current+1 accepted, current rejected', async () => {
    const { deps } = makeDeps(PROD_LIKE)
    const ok = await createAdCheckout({ slot: 3, price: 51 }, deps)
    assert.strictEqual(ok.price, 51)
    await rejects(createAdCheckout({ slot: 3, price: 50 }, deps), 'price_below_min', 51)
    // Occupied below base ($1 legacy ad on #2) → base + 1
    assert.strictEqual(getAdSlotMinBid(2, PROD_LIKE[1]), 6)
  })

  it('#11 and #12 are valid slots with $5 base', async () => {
    for (const slot of [11, 12]) {
      const { deps } = makeDeps(PROD_LIKE)
      const res = await createAdCheckout({ slot, price: 5 }, deps)
      assert.strictEqual(res.slot, slot)
      await rejects(createAdCheckout({ slot, price: 4 }, deps), 'price_below_min', 5)
    }
    await rejects(createAdCheckout({ slot: 13, price: 5 }, makeDeps(PROD_LIKE).deps), 'invalid_slot')
  })

  it('invalid price types get a specific code, never silently rounded', async () => {
    for (const price of ['abc', 11.5, -3, 0]) {
      await rejects(createAdCheckout({ slot: 1, price }, makeDeps(PROD_LIKE).deps), 'invalid_price')
    }
  })

  it('reuses an existing Whop plan with the exact price', async () => {
    const { deps, calls } = makeDeps(PROD_LIKE, { existingPlans: [11] })
    await createAdCheckout({ slot: 1, price: 11 }, deps)
    assert.strictEqual(calls[0].plan_id, 'plan_11')
    assert.strictEqual(calls[0].plan, undefined)
  })

  it('inline plan description names the slot and price, and the plan lookup uses that same text', async () => {
    const { deps, calls, lookups } = makeDeps(PROD_LIKE)
    await createAdCheckout({ slot: 1, price: 12 }, deps)
    const expected = 'Puesto 1 En Facto - $12'
    assert.strictEqual(calls[0].plan.description, expected)
    assert.strictEqual(calls[0].plan.title, 'Header Ad #1 ($12)')
    assert.strictEqual(calls[0].plan.initial_price, 12)
    assert.deepStrictEqual(lookups, [{ price: 12, description: expected }])
    assert.strictEqual(buildAdPlanDescription(1, 12), expected)
  })

  it('Whop failure → checkout_unavailable (502) with slot and price', async () => {
    const { deps } = makeDeps(PROD_LIKE, { whopFails: true })
    await rejects(createAdCheckout({ slot: 1, price: 11 }, deps), 'checkout_unavailable')
  })

  it('validateAdBid matches the server for every slot at its min', () => {
    for (const s of PROD_LIKE) {
      const min = getAdSlotMinBid(s.position, s)
      assert.ok(validateAdBid(s.position, min, s).ok)
      assert.ok(!validateAdBid(s.position, min - 1, s).ok)
    }
  })

  it('every error code has an ES and EN message', () => {
    for (const msgs of [es.modal.sale.checkout_errors, en.modal.sale.checkout_errors] as Record<string, string>[]) {
      for (const code of ['slot_required', 'invalid_slot', 'invalid_price', 'price_below_min', 'checkout_unavailable', 'generic']) {
        assert.ok(msgs[code], `missing ${code}`)
      }
    }
  })
})
