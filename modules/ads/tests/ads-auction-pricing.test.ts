import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { AD_SLOT_COUNT, getAdSlotBasePrice, getAdSlotNextPrice } from '../const/slots'
import assert from 'node:assert'
import type { Ad, AdSlot } from '../types'

// Mirrors adsService.getAuctionSlots() using the shared helpers (no hardcoded prices).
function computeSlotPricing(position: number, existingAd?: Partial<Ad> | null): AdSlot {
  const basePrice = getAdSlotBasePrice(position)

  if (existingAd && existingAd.is_active !== false) {
    const currentPrice = Number(existingAd.price) > 0 ? Number(existingAd.price) : basePrice
    return {
      position,
      ad: existingAd as Ad,
      currentPrice,
      nextPrice: getAdSlotNextPrice(position, currentPrice),
      isAvailable: false
    }
  }

  return {
    position,
    ad: null,
    currentPrice: basePrice,
    nextPrice: basePrice,
    isAvailable: true
  }
}

function buildSlotsList(activeAds: Ad[]): AdSlot[] {
  const adsByPos = new Map<number, Ad>()
  for (const ad of activeAds) {
    if (ad.position && ad.position >= 1 && ad.position <= AD_SLOT_COUNT) {
      adsByPos.set(ad.position, ad)
    }
  }

  const list: AdSlot[] = []
  for (let i = 1; i <= AD_SLOT_COUNT; i++) {
    list.push(computeSlotPricing(i, adsByPos.get(i)))
  }
  return list
}

describe('Ads Auction Pricing Rules', () => {
  it('should set $10 base price for Slot #1 when available', () => {
    const slot = computeSlotPricing(1, null)
    assert.strictEqual(slot.position, 1)
    assert.strictEqual(slot.isAvailable, true)
    assert.strictEqual(slot.currentPrice, 10)
    assert.strictEqual(slot.nextPrice, 10)
    assert.strictEqual(slot.ad, null)
  })

  it('should set $5 base price for Slots #2 through #12 when available', () => {
    for (let pos = 2; pos <= AD_SLOT_COUNT; pos++) {
      const slot = computeSlotPricing(pos, null)
      assert.strictEqual(slot.position, pos)
      assert.strictEqual(slot.isAvailable, true)
      assert.strictEqual(slot.currentPrice, 5)
      assert.strictEqual(slot.nextPrice, 5)
    }
  })

  it('should calculate correct outbid price (current + 1) for occupied slots', () => {
    const mockAd: Partial<Ad> = {
      id: 'ad-123',
      name: 'SuperSaaS',
      price: 5,
      position: 3,
      is_active: true
    }

    const slot = computeSlotPricing(3, mockAd)
    assert.strictEqual(slot.isAvailable, false)
    assert.strictEqual(slot.currentPrice, 5)
    assert.strictEqual(slot.nextPrice, 6)
  })

  it('should guarantee outbid on Slot #1 is at least $11', () => {
    const mockAd: Partial<Ad> = {
      id: 'ad-gold',
      name: 'Gold Sponsor',
      price: 10,
      position: 1,
      is_active: true
    }

    const slot = computeSlotPricing(1, mockAd)
    assert.strictEqual(slot.isAvailable, false)
    assert.strictEqual(slot.currentPrice, 10)
    assert.strictEqual(slot.nextPrice, 11)
  })

  it('should generate a deterministic list of exactly AD_SLOT_COUNT (12) slots', () => {
    const activeAds: Ad[] = [
      {
        id: 'ad-1',
        name: 'Spot 1',
        description: 'First',
        url: 'https://spot1.com',
        image_url: '',
        position: 1,
        price: 15,
        is_active: true,
        created_at: new Date().toISOString()
      },
      {
        id: 'ad-5',
        name: 'Spot 5',
        description: 'Fifth',
        url: 'https://spot5.com',
        image_url: '',
        position: 5,
        price: 3,
        is_active: true,
        created_at: new Date().toISOString()
      }
    ]

    const slots = buildSlotsList(activeAds)
    assert.strictEqual(slots.length, AD_SLOT_COUNT)

    // Slot 1 is occupied ($15, next: $16)
    assert.strictEqual(slots[0].isAvailable, false)
    assert.strictEqual(slots[0].currentPrice, 15)
    assert.strictEqual(slots[0].nextPrice, 16)

    // Slot 2 is free ($5, next: $5)
    assert.strictEqual(slots[1].isAvailable, true)
    assert.strictEqual(slots[1].currentPrice, 5)

    // Slot 5 is occupied ($3, next: $6 since basePrice + 1 = 6)
    assert.strictEqual(slots[4].isAvailable, false)
    assert.strictEqual(slots[4].currentPrice, 3)
    assert.strictEqual(slots[4].nextPrice, 6)

    // Count available slots
    const availableCount = slots.filter(s => s.isAvailable).length
    assert.strictEqual(availableCount, AD_SLOT_COUNT - 2)
  })
})

describe('Ads modal copy and layout', () => {
  const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

  it('should not show a "10 cupos" / "10 spots" badge in any locale or component', () => {
    const files = [
      '../locales/es.json',
      '../locales/en.json',
      '../components/AddAdModal.vue'
    ]
    for (const f of files) {
      assert.doesNotMatch(read(f), /10\s+cupos/i, `${f} still contains "10 cupos"`)
      assert.doesNotMatch(read(f), /10\s+spots/i, `${f} still contains "10 spots"`)
    }
  })

  it('should render the sale slot pills in a single 12-column row', () => {
    const modal = read('../components/AddAdModal.vue')
    assert.match(modal, /grid-cols-12/)
    assert.doesNotMatch(modal, /grid-cols-10/)
  })
})
