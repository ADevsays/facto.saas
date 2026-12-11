import { describe, it } from 'node:test'
import assert from 'node:assert'
import { AD_ANALYTICS_EVENTS, AD_MODAL_SOURCES } from '../const/analytics'
import {
  buildImpressionKey,
  createAdModalSession,
  createImpressionDedupe,
  createTrailingBuffer,
  isDebouncedModalElement,
  normalizeAdModalSource,
  normalizeCloseMethod,
  type TimerApi
} from '../utils/ad-analytics'

describe('Ad analytics events', () => {
  it('uses distinct events for the bid and auction modals', () => {
    assert.strictEqual(AD_ANALYTICS_EVENTS.bidModalOpened, 'ad_bid_modal_opened')
    assert.strictEqual(AD_ANALYTICS_EVENTS.auctionModalOpened, 'ad_auction_modal_opened')
    assert.notStrictEqual(AD_ANALYTICS_EVENTS.bidModalOpened, AD_ANALYTICS_EVENTS.auctionModalOpened)
  })

  it('exposes the full ad funnel event names', () => {
    assert.strictEqual(AD_ANALYTICS_EVENTS.impression, 'ad_impression')
    assert.strictEqual(AD_ANALYTICS_EVENTS.click, 'ad_click')
    assert.strictEqual(AD_ANALYTICS_EVENTS.availableSlotClick, 'ad_available_slot_click')
    assert.strictEqual(AD_ANALYTICS_EVENTS.ctaClick, 'ad_cta_click')
    assert.strictEqual(AD_ANALYTICS_EVENTS.modalInteraction, 'ad_modal_interaction')
    assert.strictEqual(AD_ANALYTICS_EVENTS.modalClosed, 'ad_modal_closed')
    assert.strictEqual(AD_ANALYTICS_EVENTS.checkoutFailed, 'ad_checkout_failed')
    assert.strictEqual(AD_ANALYTICS_EVENTS.setupCompleted, 'ad_setup_completed')
  })
})

describe('Impression dedupe', () => {
  it('builds keys from placement, slot, occupant and face', () => {
    assert.strictEqual(
      buildImpressionKey({ placement: 'band_left', slotPosition: 3, state: 'occupied', adId: 'ad-9', face: 1 }),
      'band_left:3:ad-9:1'
    )
    assert.strictEqual(
      buildImpressionKey({ placement: 'right_rail', slotPosition: 11, state: 'available', face: 0 }),
      'right_rail:11:available:0'
    )
  })

  it('counts a key only once until reset', () => {
    const dedupe = createImpressionDedupe()
    assert.strictEqual(dedupe.claim('a'), true)
    assert.strictEqual(dedupe.claim('a'), false)
    assert.strictEqual(dedupe.claim('b'), true)
    dedupe.reset()
    assert.strictEqual(dedupe.size, 0)
    assert.strictEqual(dedupe.claim('a'), true)
  })

  it('keeps front and back faces as separate impressions', () => {
    const dedupe = createImpressionDedupe()
    const front = buildImpressionKey({ placement: 'band_left', slotPosition: 1, state: 'available', face: 0 })
    const back = buildImpressionKey({ placement: 'band_left', slotPosition: 1, state: 'available', face: 1 })
    assert.strictEqual(dedupe.claim(front), true)
    assert.strictEqual(dedupe.claim(back), true)
  })
})

describe('Ad modal session', () => {
  it('returns null when closing without an active session', () => {
    const session = createAdModalSession()
    assert.strictEqual(session.end('escape', 100), null)
    assert.strictEqual(session.recordInteraction('close_button', {}, 100), null)
  })

  it('tracks last element, interaction count and time open', () => {
    const session = createAdModalSession()
    session.start({ modal: 'bid', openedAt: 1000, source: 'band_card', slotPosition: 4, price: 5 })
    session.recordInteraction('slot_row', { slotPosition: 5 }, 1200)
    session.recordInteraction('bid_preset_x2', { bidValue: 10 }, 1500)
    const payload = session.end('close_button', 4000)
    assert.ok(payload)
    assert.strictEqual(payload.modal, 'bid')
    assert.strictEqual(payload.method, 'close_button')
    assert.strictEqual(payload.last_element, 'bid_preset_x2')
    assert.strictEqual(payload.interaction_count, 2)
    assert.strictEqual(payload.time_open_ms, 3000)
    assert.strictEqual(payload.slot_position, 4)
    assert.strictEqual(payload.bid_value, 10)
    assert.strictEqual(payload.source, 'band_card')
    assert.strictEqual(payload.converted, false)
  })

  it('marks checkout closes as conversions instead of abandonment', () => {
    const session = createAdModalSession()
    session.start({ modal: 'bid', openedAt: 0, source: 'featured', slotPosition: 1, price: 10 })
    session.recordInteraction('checkout_button', { bidValue: 12 }, 500)
    const payload = session.end('checkout', 600)
    assert.ok(payload)
    assert.strictEqual(payload.method, 'checkout')
    assert.strictEqual(payload.converted, true)
    assert.strictEqual(payload.last_element, 'checkout_button')
    assert.strictEqual(session.isActive(), false)
  })

  it('emits the bid input focus only once per opening', () => {
    const session = createAdModalSession()
    session.start({ modal: 'bid', openedAt: 0, source: 'cta', slotPosition: 2 })
    const first = session.recordInteraction('bid_input_focus', {}, 100)
    const second = session.recordInteraction('bid_input_focus', {}, 200)
    assert.strictEqual(first?.emit, true)
    assert.strictEqual(second?.emit, false)
  })

  it('reports auction sessions without a slot or bid value', () => {
    const session = createAdModalSession()
    session.start({ modal: 'auction', openedAt: 0, source: 'cta' })
    session.recordInteraction('reclaim_button', { slotPosition: 3 }, 50)
    const payload = session.end('to_bid_modal', 80)
    assert.ok(payload)
    assert.strictEqual(payload.modal, 'auction')
    assert.strictEqual(payload.method, 'to_bid_modal')
    assert.strictEqual(payload.last_element, 'reclaim_button')
    assert.strictEqual(payload.bid_value, null)
  })

  it('reports elapsed time and source to checkout while open', () => {
    const session = createAdModalSession()
    session.start({ modal: 'bid', openedAt: 1000, source: 'url_action', slotPosition: 7 })
    const context = session.getContext(1750)
    assert.strictEqual(context.source, 'url_action')
    assert.strictEqual(context.slotPosition, 7)
    assert.strictEqual(context.elapsedMs, 750)
  })
})

describe('Bid increment debounce', () => {
  it('treats only increment and decrement as debounced elements', () => {
    assert.strictEqual(isDebouncedModalElement('bid_increment'), true)
    assert.strictEqual(isDebouncedModalElement('bid_decrement'), true)
    assert.strictEqual(isDebouncedModalElement('checkout_button'), false)
  })

  it('flushes only the last value after the quiet period', () => {
    const scheduled: Array<{ fn: () => void; ms: number; id: number }> = []
    let nextId = 1
    const timers: TimerApi = {
      setTimeout: (fn, ms) => {
        const id = nextId++
        scheduled.push({ fn, ms, id })
        return id
      },
      clearTimeout: (handle) => {
        const index = scheduled.findIndex(item => item.id === handle)
        if (index >= 0) scheduled.splice(index, 1)
      }
    }
    const flushed: number[] = []
    const buffer = createTrailingBuffer<number>(800, value => flushed.push(value), timers)
    buffer.push(1)
    buffer.push(2)
    buffer.push(3)
    assert.strictEqual(scheduled.length, 1)
    assert.strictEqual(scheduled[0].ms, 800)
    assert.deepStrictEqual(flushed, [])
    scheduled[0].fn()
    assert.deepStrictEqual(flushed, [3])
  })

  it('flush emits pending value immediately and cancel drops it', () => {
    const timers: TimerApi = { setTimeout: () => 1, clearTimeout: () => {} }
    const flushed: string[] = []
    const buffer = createTrailingBuffer<string>(800, value => flushed.push(value), timers)
    buffer.push('a')
    buffer.flush()
    assert.deepStrictEqual(flushed, ['a'])
    buffer.push('b')
    buffer.cancel()
    buffer.flush()
    assert.deepStrictEqual(flushed, ['a'])
  })
})

describe('Source and close method normalization', () => {
  it('accepts known sources and falls back for anything else', () => {
    assert.ok(AD_MODAL_SOURCES.length > 0)
    assert.strictEqual(normalizeAdModalSource('featured', 'cta'), 'featured')
    assert.strictEqual(normalizeAdModalSource(undefined, 'cta'), 'cta')
    assert.strictEqual(normalizeAdModalSource({ type: 'click' }, 'dashboard'), 'dashboard')
  })

  it('accepts known close methods and falls back for event objects', () => {
    assert.strictEqual(normalizeCloseMethod('backdrop', 'close_button'), 'backdrop')
    assert.strictEqual(normalizeCloseMethod(new Event('click'), 'close_button'), 'close_button')
  })
})
