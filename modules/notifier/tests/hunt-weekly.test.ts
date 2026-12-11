import 'dotenv/config'
import { describe, it } from 'node:test'
import assert from 'node:assert'
import { buildHuntWeeklyRecap, huntWeekKey, previousClosedWeekStart, detectHuntWeeklyRecap } from '../server/services/detectors/hunt-weekly.detector'
import { renderHuntWeeklyRecapMessage } from '../server/services/formatters/message.templates'
import { setup, state, huntEntry, MockHunt } from './_digest-fixtures'

describe('Hunt weekly recap detector', () => {
  it('targets the Monday–Sunday week just closed and builds an ISO week key', () => {
    assert.strictEqual(previousClosedWeekStart('2026-11-23'), '2026-11-16')
    assert.strictEqual(huntWeekKey('2026-11-16'), 'hunt_week:2026-W47')
    assert.strictEqual(huntWeekKey('2026-01-05'), 'hunt_week:2026-W02')
    assert.strictEqual(huntWeekKey('2025-12-29'), 'hunt_week:2026-W01')
  })

  it('returns nothing for an empty week', async () => {
    assert.strictEqual(buildHuntWeeklyRecap('2026-11-16', []), null)
    assert.strictEqual(detectHuntWeeklyRecap('2026-11-16', []), null)
    const { storage, orchestrator, sent } = await setup({ current: state('2026-11-23', 5), hunt: new MockHunt([]) })
    const r = await orchestrator.runHuntWeeklyCycle({ dateStr: '2026-11-23' })
    assert.strictEqual(r.status, 'empty_week')
    assert.strictEqual(sent.length, 0)
    assert.strictEqual((await storage.getEventsSince('2000-01-01')).length, 0)
  })

  it('renders podium with medals, top 10, totals and a UTM CTA to /hunt/week', () => {
    const payload = buildHuntWeeklyRecap('2026-11-16', Array.from({ length: 12 }, (_, i) => huntEntry(i + 1)))!
    assert.strictEqual(payload.launchesCount, 12)
    assert.strictEqual(payload.top10.length, 10)
    const { text, valid } = renderHuntWeeklyRecapMessage(payload)
    assert.ok(valid)
    for (const m of ['🥇', '🥈', '🥉', 'Top 10', '10. Launch 10', '12</b> lanzamientos', 'comentarios']) assert.ok(text.includes(m), m)
    assert.ok(!text.includes('Launch 11'))
    assert.ok(text.includes('/hunt/week?start=2026-11-16&amp;utm_source=telegram') || text.includes('/hunt/week?start=2026-11-16&utm_source=telegram'))
    assert.ok(text.includes('utm_campaign=hunt_weekly'))
  })

  it('is idempotent per ISO week', async () => {
    const { orchestrator, sent } = await setup({ current: state('2026-11-24', 5), hunt: new MockHunt([huntEntry(1)]) })
    const r1 = await orchestrator.runHuntWeeklyCycle({ dateStr: '2026-11-24', weekStart: '2026-11-16' })
    const r2 = await orchestrator.runHuntWeeklyCycle({ dateStr: '2026-11-24', weekStart: '2026-11-16' })
    assert.strictEqual(r1.status, 'enqueued')
    assert.strictEqual(r2.status, 'already_sent')
    assert.strictEqual(sent.length, 1)
  })
})

describe('Monday merge (recap + smart digest)', () => {
  it('sends a single merged message when the digest is due on Monday', async () => {
    const { storage, orchestrator, sent } = await setup({
      lastDigest: state('2026-11-16', 10), current: state('2026-11-23', 16), hunt: new MockHunt([huntEntry(1), huntEntry(2), huntEntry(3)])
    })
    const r = await orchestrator.runHuntWeeklyCycle({ dateStr: '2026-11-23' })
    assert.strictEqual(r.status, 'merged')
    assert.strictEqual(sent.length, 1)
    assert.ok(sent[0].includes('Resumen de Facto') && sent[0].includes('🥇') && sent[0].includes('Facto Hunt'))
    const events = await storage.getEventsSince('2000-01-01')
    const hunt = events.find(e => e.dedupeKey === 'hunt_week:2026-W47')!
    assert.strictEqual(hunt.status, 'skipped')
    assert.strictEqual(hunt.skipReason, 'merged_into_digest')

    // The 23:00 digest on the same Monday does not send a second message.
    const d = await orchestrator.runSmartDigestCycle({ dateStr: '2026-11-23' })
    assert.strictEqual(d.sent, false)
    assert.strictEqual(sent.length, 1)
    // And the recap is not resent.
    assert.strictEqual((await orchestrator.runHuntWeeklyCycle({ dateStr: '2026-11-23' })).status, 'already_sent')
  })

  it('sends the recap alone when the digest is not due, and the Monday digest then waits', async () => {
    const { orchestrator, sent } = await setup({
      lastDigest: state('2026-11-20', 10), current: state('2026-11-23', 13), hunt: new MockHunt([huntEntry(1)])
    })
    const r = await orchestrator.runHuntWeeklyCycle({ dateStr: '2026-11-23' })
    assert.strictEqual(r.status, 'enqueued')
    assert.strictEqual(r.merged, false)
    assert.strictEqual(sent.length, 1)
    const d = await orchestrator.runSmartDigestCycle({ dateStr: '2026-11-23' })
    assert.strictEqual(d.reason, 'monday_hunt_recap_already_sent')
    assert.strictEqual(sent.length, 1)
  })
})
