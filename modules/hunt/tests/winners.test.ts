import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { compareHuntRank, normalizeWinnersLimit, pickTopWinners } from '../utils/winners'

const root = resolve(import.meta.dirname, '../../..')
const row = (id: string, launch_date: string, vote_score: number | null = 0, extra: Record<string, unknown> = {}) => ({ id, launch_date, vote_score, upvotes_count: 0, rating_average: null, launched_at: `${launch_date}T10:00:00Z`, ...extra })
const ids = (rows: { id: string }[]) => rows.map(r => r.id)

test('real scenario: only the entries with positive votes are ranked (nidoraiz, then Gastroflow)', () => {
  const rows = [
    row('fundingroom', '2026-12-19', 0),
    row('vortex', '2026-12-18', 0), row('cuantia', '2026-12-18', 0), row('ahivoy', '2026-12-18', 0), row('shimzy', '2026-12-18', 0),
    row('gastroflow', '2026-12-14', 1),
    row('nidoraiz', '2026-12-11', 2)
  ]
  assert.deepEqual(ids(pickTopWinners(rows)), ['nidoraiz', 'gastroflow'])
})

test('zero, negative and null scores are excluded', () => {
  const rows = [row('neg', '2026-12-10', -1), row('zero', '2026-12-10', 0), row('nil', '2026-12-10', null), row('pos', '2026-12-01', 1)]
  assert.deepEqual(ids(pickTopWinners(rows)), ['pos'])
  assert.deepEqual(pickTopWinners([]), [])
})

test('current week and today are included, no date cutoff', () => {
  const rows = [row('thisweek', '2026-12-14', 4), row('today', '2026-12-19', 9), row('old', '2026-11-02', 1)]
  assert.deepEqual(ids(pickTopWinners(rows)), ['today', 'thisweek', 'old'])
})

test('order follows compareHuntRank and does not depend on input order', () => {
  const rows = [
    row('by-votes-low', '2026-12-01', 2),
    row('by-votes-high', '2026-12-05', 7),
    row('tie-upvotes-low', '2026-12-02', 3, { upvotes_count: 1 }),
    row('tie-upvotes-high', '2026-12-03', 3, { upvotes_count: 4 }),
    row('tie-rating-null', '2026-12-04', 3, { upvotes_count: 4, rating_average: null }),
    row('tie-rating-set', '2026-12-04', 3, { upvotes_count: 4, rating_average: '4.5' }),
    row('tie-launch-late', '2026-12-06', 3, { upvotes_count: 4, rating_average: '4.5', launched_at: '2026-12-06T12:00:00Z' }),
    row('tie-launch-early', '2026-12-06', 3, { upvotes_count: 4, rating_average: '4.5', launched_at: '2026-12-06T08:00:00Z' })
  ]
  const expected = ['by-votes-high', 'tie-rating-set', 'tie-launch-early', 'tie-launch-late', 'tie-upvotes-high', 'tie-rating-null', 'tie-upvotes-low', 'by-votes-low']
  assert.deepEqual(ids(pickTopWinners(rows, 10)), expected)
  assert.deepEqual(ids(pickTopWinners([...rows].reverse(), 10)), expected)
})

test('limit slices the ranking', () => {
  const rows = [row('a', '2026-12-01', 5), row('b', '2026-12-02', 4), row('c', '2026-12-03', 3)]
  assert.deepEqual(ids(pickTopWinners(rows, 2)), ['a', 'b'])
  assert.deepEqual(ids(pickTopWinners(rows)), ['a', 'b', 'c'])
  assert.deepEqual(pickTopWinners(rows, 0), [])
})

test('tie-breakers follow the /hunt order', () => {
  const day = '2026-11-20'
  assert.ok(compareHuntRank(row('x', day, 3, { upvotes_count: 4 }), row('y', day, 3, { upvotes_count: 2 })) < 0)
  assert.ok(compareHuntRank(row('x', day, 3, { rating_average: null }), row('y', day, 3, { rating_average: '4.5' })) > 0)
  assert.ok(compareHuntRank(row('x', day, 3, { launched_at: '2026-11-20T09:00:00Z' }), row('y', day, 3, { launched_at: '2026-11-20T11:00:00Z' })) < 0)
  assert.ok(compareHuntRank(row('a', day, 3), row('b', day, 3)) < 0)
})

test('limit is normalised (default 5, max 10)', () => {
  assert.equal(normalizeWinnersLimit(undefined), 5)
  assert.equal(normalizeWinnersLimit('0'), 5)
  assert.equal(normalizeWinnersLimit('3'), 3)
  assert.equal(normalizeWinnersLimit(99), 10)
})

test('endpoint runs one query ordered like compareHuntRank, with score > 0 and the limit in SQL', () => {
  const api = readFileSync(resolve(root, 'modules/hunt/server/api/hunt/winners.get.ts'), 'utf8')
  assert.match(api, /\.gt\('vote_score', 0\)/)
  assert.match(api, /\.order\('vote_score', \{ ascending: false/)
  assert.match(api, /\.order\('upvotes_count', \{ ascending: false/)
  assert.match(api, /\.order\('rating_average', \{ ascending: false/)
  assert.match(api, /\.order\('launched_at', \{ ascending: true/)
  assert.match(api, /\.order\('id', \{ ascending: true \}\)/)
  assert.match(api, /\.limit\(limit\)/)
  assert.doesNotMatch(api, /\.range\(/)
  assert.doesNotMatch(api, /\.lt\('launch_date'/)
  assert.match(api, /\.eq\('saas_entries\.is_incognito', false\)/)
})

test('right rail loads winners from /api/hunt/winners with the #rank label', () => {
  const rail = readFileSync(resolve(root, 'modules/ads/sections/AdsRightRailSection.vue'), 'utf8')
  assert.match(rail, /\/api\/hunt\/winners/)
  assert.doesNotMatch(rail, /period: 'week'/)
  assert.match(rail, /#\{\{ index \+ 1 \}\}/)
})
