import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { compareHuntRank, normalizeWinnersLimit, pickRecentWinners } from '../utils/winners'

const root = resolve(import.meta.dirname, '../../..')
const row = (id: string, launch_date: string, vote_score = 0, extra: Record<string, unknown> = {}) => ({ id, launch_date, vote_score, upvotes_count: 0, rating_average: null, launched_at: `${launch_date}T10:00:00Z`, ...extra })

test('a launch older than 7 days still shows as previous winner (Codecollab regression)', () => {
  const winners = pickRecentWinners([row('codecollab', '2026-11-19', 3)], '2026-11-26')
  assert.deepEqual(winners.map(w => w.id), ['codecollab'])
})

test('picks one winner per closed day, most recent day first, limited', () => {
  const rows = [
    row('a', '2026-11-20', 2), row('b', '2026-11-20', 5),
    row('c', '2026-11-18', 1),
    row('d', '2026-11-22', 0), row('e', '2026-11-10', 9)
  ]
  assert.deepEqual(pickRecentWinners(rows, '2026-11-26', 3).map(w => w.id), ['d', 'b', 'c'])
})

test('today is still open and never counts as a previous winner', () => {
  assert.deepEqual(pickRecentWinners([row('live', '2026-11-26', 50), row('old', '2026-11-19', 1)], '2026-11-26').map(w => w.id), ['old'])
  assert.deepEqual(pickRecentWinners([row('live', '2026-11-26', 50)], '2026-11-26'), [])
  assert.deepEqual(pickRecentWinners([], '2026-11-26'), [])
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

test('winners are read in a stable /hunt order so a day split across pages keeps its real winner', () => {
  const api = readFileSync(resolve(root, 'modules/hunt/server/api/hunt/winners.get.ts'), 'utf8')
  assert.doesNotMatch(api, /\.limit\(SCAN_ROWS\)/)
  assert.match(api, /\.order\('launch_date', \{ ascending: false \}\)/)
  assert.match(api, /\.order\('vote_score', \{ ascending: false/)
  assert.match(api, /\.order\('id', \{ ascending: true \}\)/)
  assert.match(api, /\.range\(from, from \+ PAGE_SIZE - 1\)/)
})

test('right rail loads winners from /api/hunt/winners instead of the rolling week', () => {
  const rail = readFileSync(resolve(root, 'modules/ads/sections/AdsRightRailSection.vue'), 'utf8')
  const api = readFileSync(resolve(root, 'modules/hunt/server/api/hunt/winners.get.ts'), 'utf8')
  assert.match(rail, /\/api\/hunt\/winners/)
  assert.doesNotMatch(rail, /period: 'week'/)
  assert.match(api, /\.eq\('saas_entries\.is_incognito', false\)/)
  assert.match(api, /\.lt\('launch_date', today\)/)
})
