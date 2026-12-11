import 'dotenv/config'
import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  computeNoveltyScore, decideDigestSend, diffStateSignals, emptySignals, countEventSignals, smartDigestKey
} from '../server/services/digest-scheduler.service'
import { renderSmartDigestMessage } from '../server/services/formatters/message.templates'
import { setup, state, MockHunt } from './_digest-fixtures'

describe('Digest scheduler: pure rules', () => {
  it('weights novelty signals from config', () => {
    assert.strictEqual(computeNoveltyScore(emptySignals()), 0)
    assert.strictEqual(computeNoveltyScore({ newStartups: 1, huntLaunches: 1, top10Changes: 1, countryRecords: 1, globalRevenueJump: true, visitsRecords: 1, voteMilestones: 1 }), 10 + 8 + 6 + 8 + 10 + 6 + 4)
  })

  it('sends at the threshold (>=40) once 2 days have passed', () => {
    assert.deepStrictEqual(decideDigestSend({ score: 40, daysSinceLast: 2 }).reason, 'threshold')
    assert.strictEqual(decideDigestSend({ score: 40, daysSinceLast: 2 }).send, true)
    assert.strictEqual(decideDigestSend({ score: 39, daysSinceLast: 3 }).send, false)
    assert.strictEqual(decideDigestSend({ score: 39, daysSinceLast: 3 }).reason, 'below_threshold')
  })

  it('respects the 2-day minimum even with a high score', () => {
    const d = decideDigestSend({ score: 200, daysSinceLast: 1 })
    assert.strictEqual(d.send, false)
    assert.strictEqual(d.reason, 'min_interval')
  })

  it('forces the send at 7 days only when score > 0', () => {
    assert.strictEqual(decideDigestSend({ score: 4, daysSinceLast: 6 }).send, false)
    const d = decideDigestSend({ score: 4, daysSinceLast: 7 })
    assert.strictEqual(d.send, true)
    assert.strictEqual(d.reason, 'max_interval')
  })

  it('never sends with score 0 (even after many days), unless forced', () => {
    assert.strictEqual(decideDigestSend({ score: 0, daysSinceLast: 30 }).send, false)
    assert.strictEqual(decideDigestSend({ score: 0, daysSinceLast: Infinity }).reason, 'no_news')
    assert.strictEqual(decideDigestSend({ score: 0, daysSinceLast: 0, force: true }).send, true)
  })

  it('derives state signals: new startups, top10 entries and +5% global revenue', () => {
    const prev = state('2026-11-20', 10, 100000)
    const curr = state('2026-11-24', 12, 105000)
    curr.ranking[0] = { ...curr.ranking[0], id: 'brand-new' }
    const s = diffStateSignals(prev, curr)
    assert.strictEqual(s.newStartups, 3)
    assert.strictEqual(s.top10Changes, 1)
    assert.strictEqual(s.globalRevenueJump, true)
    assert.strictEqual(diffStateSignals(prev, state('2026-11-24', 10, 104999)).globalRevenueJump, false)
  })

  it('counts outbox record events once per dedupe key', () => {
    const c = countEventSignals([
      { eventType: 'country_record', dedupeKey: 'a' }, { eventType: 'country_record', dedupeKey: 'a' },
      { eventType: 'visits_record', dedupeKey: 'b' }, { eventType: 'hunt_votes_milestone' as any, dedupeKey: 'c' }
    ])
    assert.deepStrictEqual(c, { countryRecords: 1, visitsRecords: 1, voteMilestones: 1 })
  })
})

describe('Smart digest cycle', () => {
  it('sends a period digest with key digest:<from>:<to> and is idempotent', async () => {
    const { storage, orchestrator, sent } = await setup({ lastDigest: state('2026-11-20', 10), current: state('2026-11-24', 15) })
    const r1 = await orchestrator.runSmartDigestCycle({ dateStr: '2026-11-24' })
    assert.strictEqual(r1.decision!.send, true)
    assert.strictEqual(r1.dedupeKey, smartDigestKey('2026-11-20', '2026-11-24'))
    assert.strictEqual(r1.digestEnqueued, true)
    assert.strictEqual(sent.length, 1)
    assert.ok(sent[0].includes('En los últimos 4 días'))
    assert.ok(!sent[0].includes(String(Date.now()).slice(0, 6)))

    // Same day again (even with new data): the last digest is now today -> min interval, nothing sent.
    orchestrator.snapshotService.captureCurrentState = async () => state('2026-11-24', 25)
    const r2 = await orchestrator.runSmartDigestCycle({ dateStr: '2026-11-24' })
    assert.strictEqual(r2.digestEnqueued, false)
    assert.strictEqual(r2.decision!.reason, 'min_interval')
    assert.strictEqual(sent.length, 1)

    // Re-enqueueing the same key is deduplicated.
    const dup = await storage.enqueueEvent({ eventType: 'digest', dedupeKey: r1.dedupeKey!, payload: {}, priority: 'high', status: 'pending', maxAttempts: 3, scheduledFor: new Date().toISOString() })
    assert.strictEqual(dup, null)
  })

  it('does not send when nothing changed (score 0), even after 7+ days', async () => {
    const { orchestrator, sent } = await setup({ lastDigest: state('2026-11-01', 10), current: state('2026-11-24', 10) })
    const r = await orchestrator.runSmartDigestCycle({ dateStr: '2026-11-24' })
    assert.strictEqual(r.decision!.score, 0)
    assert.strictEqual(r.sent, false)
    assert.strictEqual(sent.length, 0)
  })

  it('counts Hunt launches and forces at 7 days with a small score', async () => {
    const { orchestrator, sent } = await setup({ lastDigest: state('2026-11-17', 10), current: state('2026-11-24', 10), hunt: new MockHunt([], 1) })
    const r = await orchestrator.runSmartDigestCycle({ dateStr: '2026-11-24' })
    assert.strictEqual(r.decision!.score, 8)
    assert.strictEqual(r.decision!.reason, 'max_interval')
    assert.strictEqual(sent.length, 1)
  })

  it('dryRun previews without writing; force overrides the rules', async () => {
    const { storage, orchestrator, sent } = await setup({ lastDigest: state('2026-11-23', 10), current: state('2026-11-24', 10) })
    const preview = await orchestrator.runSmartDigestCycle({ dateStr: '2026-11-24', dryRun: true, force: true })
    assert.strictEqual(preview.dryRun, true)
    assert.ok(preview.preview && preview.preview.includes('Resumen de Facto'))
    assert.strictEqual((await storage.getEventsSince('2000-01-01')).length, 0)
    assert.strictEqual(sent.length, 0)
  })

  it('renders the optional popular categories line', () => {
    const text = renderSmartDigestMessage({
      dateStr: '24 nov', newStartupsCount: 1, newStartupsSummary: [{ name: 'X', category: 'IA', mrr: 1 }],
      globalRevenue: 1000, globalRevenueFormatted: '$1K', globalRevenueChange: 0, globalRevenueChangeFormatted: '$0',
      topCountryMovers: [], rankingHighlights: [], visitsSummary: null, opportunities: [], isQuietDay: false,
      periodDays: 3, fromDate: '2026-11-21', toDate: '2026-11-24', popularCategories: [{ name: 'IA', views: 10, startups: 2 }]
    }).text
    assert.ok(text.includes('Categorías populares: IA'))
    assert.ok(text.includes('En los últimos 3 días'))
  })
})
