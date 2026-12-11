import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { aggregateCountryRevenue, formatCompactUsd, lastDays, localizeCountryName, normalizeRailCountriesLimit, summarizeRailStats } from '../utils/rail-overview'

const root = resolve(import.meta.dirname, '../../..')
const co = { name: 'Colombia', slug: 'colombia', flag: '🇨🇴', iso_code: null }
const mx = { name: 'México', slug: 'mexico', flag: '🇲🇽', iso_code: 'MX' }
const ar = { name: 'Argentina', slug: 'argentina', flag: '🇦🇷', iso_code: 'ar' }
const stripe = { slug: 'stripe' }

test('country ranking sums connected revenue, excludes incognito and global, and sorts', () => {
  const rows = [
    { revenue: 1000, payment_providers: stripe, countries: [co] },
    { revenue: 500, payment_providers: [stripe], countries: [co] },
    { revenue: 9999, payment_providers: stripe, countries: [mx], is_incognito: true },
    { revenue: 2000, payment_providers: null, countries: [mx] },
    { revenue: 800, payment_providers: stripe, countries: [mx] },
    { revenue: 50_000, payment_providers: stripe, countries: [{ name: 'Global', slug: 'global' }] },
    { revenue: null, payment_providers: stripe, countries: [ar] },
    { revenue: 100, payment_providers: stripe, countries: [] }
  ]
  const result = aggregateCountryRevenue(rows)
  assert.deepEqual(result.map(c => [c.slug, c.totalRevenue, c.startupsCount]), [['colombia', 1500, 2], ['mexico', 800, 2], ['argentina', 0, 1]])
  assert.equal(result[0].isoCode, 'co')
  assert.equal(result[1].isoCode, 'mx')
  assert.equal(aggregateCountryRevenue(rows, 1).length, 1)
  assert.deepEqual(aggregateCountryRevenue([]), [])
})

test('country ties break by startups then slug', () => {
  const rows = [
    { revenue: 0, payment_providers: stripe, countries: [mx] },
    { revenue: 0, payment_providers: stripe, countries: [ar] },
    { revenue: 0, payment_providers: stripe, countries: [ar] },
    { revenue: 0, payment_providers: stripe, countries: [co] }
  ]
  assert.deepEqual(aggregateCountryRevenue(rows).map(c => c.slug), ['argentina', 'colombia', 'mexico'])
})

test('rail stats use the /stats verified revenue rule and a 7-day visits window', () => {
  const rows = [
    { revenue: 1000.4, mrr: 0 },
    { revenue: 0, mrr: 50 },
    { revenue: 300, mrr: null, is_incognito: true },
    { revenue: 'x', mrr: null },
    { revenue: -5, mrr: null }
  ]
  const views = new Map([['2026-11-26', 10], ['2026-11-20', 5], ['2026-11-19', 100], ['2026-11-27', 7]])
  assert.deepEqual(summarizeRailStats(rows, views, '2026-11-26', 1), { totalRevenue: 1300, startups: 5, viewsWeek: 15, huntLaunchesWeek: 1 })
  assert.deepEqual(summarizeRailStats([], {}, '2026-11-26', null), { totalRevenue: 0, startups: 0, viewsWeek: 0, huntLaunchesWeek: null })
})

test('helpers: day window, limit, localized names and compact USD', () => {
  assert.deepEqual(lastDays('2026-03-01', 3), ['2026-03-01', '2026-02-28', '2026-02-27'])
  assert.equal(normalizeRailCountriesLimit(undefined), 5)
  assert.equal(normalizeRailCountriesLimit(3), 3)
  assert.equal(normalizeRailCountriesLimit(50), 5)
  assert.equal(localizeCountryName('mx', 'México', 'en'), 'Mexico')
  assert.equal(localizeCountryName('', 'Global', 'en'), 'Global')
  assert.equal(formatCompactUsd(950), '$950')
  assert.equal(formatCompactUsd(12_400), '$12.4K')
  assert.equal(formatCompactUsd(2_000_000), '$2M')
})

test('rail endpoint is CDN-cached 15 minutes and the cards share one lazy fetch', () => {
  const api = readFileSync(resolve(root, 'server/api/stats/rail.get.ts'), 'utf8')
  const composable = readFileSync(resolve(root, 'modules/ads/composables/useRailOverview.ts'), 'utf8')
  assert.match(api, /s-maxage=900/)
  assert.match(composable, /useLazyFetch/)
  assert.match(composable, /key: 'facto-rail-overview'/)
})
