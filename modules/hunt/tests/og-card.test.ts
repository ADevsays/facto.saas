import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { normalizeHuntOgProps, normalizeHuntOgCount, resolveHuntOgLogoUrl } from '../utils/og-card'

const projectRoot = resolve(import.meta.dirname, '../../..')

function assertJsonStable(props: Record<string, unknown>) {
  assert.deepEqual(JSON.parse(JSON.stringify(props)), props)
  for (const [key, value] of Object.entries(props)) {
    assert.notEqual(value, null, `${key} must be omitted, not null`)
    assert.notEqual(value, undefined, `${key} must be omitted, not undefined`)
    assert.notEqual(value, '', `${key} must not be empty`)
    if (typeof value === 'number') assert.ok(Number.isFinite(value), `${key} must be finite`)
    assert.doesNotMatch(String(value), /NaN|undefined|null/)
  }
}

test('Hunt OG: full entry keeps every field and formats the rating', () => {
  const props = normalizeHuntOgProps({
    name: '  Acme  ', tagline: 'Facturas   en segundos', logoUrl: 'https://cdn.test/logo.png', websiteUrl: 'acme.io',
    votes: 57, position: 2, period: 'day', ratingAverage: '4.333', ratingCount: 3, screenshotUrl: 'https://cdn.test/s.webp'
  })
  assert.deepEqual(props, {
    name: 'Acme', initial: 'A', votes: 57, logoUrl: 'https://cdn.test/logo.png', tagline: 'Facturas en segundos',
    position: 2, period: 'day', ratingAverage: '4.3', ratingCount: 3, screenshotUrl: 'https://cdn.test/s.webp'
  })
  assertJsonStable(props as any)
})

test('Hunt OG: missing values are omitted or 0, never NaN/null/empty', () => {
  const props = normalizeHuntOgProps({ name: null, votes: 'abc', position: null, ratingAverage: null, ratingCount: 0, tagline: '', logoUrl: null, screenshotUrl: '' })
  assert.deepEqual(props, { name: 'Startup', initial: 'S', votes: 0 })
  assertJsonStable(props as any)
  assert.deepEqual(normalizeHuntOgProps(undefined), { name: 'Startup', initial: 'S', votes: 0 })
  assert.equal(normalizeHuntOgCount(Number.NaN), 0)
  assert.equal(normalizeHuntOgCount(-4), 0)
  assert.equal(normalizeHuntOgCount('12'), 12)
})

test('Hunt OG: rating only when there are ratings; week period kept', () => {
  const noRatings = normalizeHuntOgProps({ name: 'X', votes: 1, ratingAverage: 4.5, ratingCount: 0, position: 3, period: 'week' })
  assert.equal(noRatings.ratingAverage, undefined)
  assert.equal(noRatings.period, 'week')
  const nanRating = normalizeHuntOgProps({ name: 'X', ratingAverage: 'NaN', ratingCount: 2 })
  assert.equal('ratingAverage' in nanRating, false)
  assert.equal('ratingCount' in nanRating, false)
  assert.equal('period' in normalizeHuntOgProps({ name: 'X', position: 0, period: 'day' }), false)
})

test('Hunt OG: logo fallback follows SaasLogo (stored logo, Google favicon, initial)', () => {
  assert.equal(resolveHuntOgLogoUrl('https://cdn.test/l.png', 'acme.io'), 'https://cdn.test/l.png')
  assert.match(resolveHuntOgLogoUrl('https://acme.io/favicon.ico', 'https://www.acme.io'), /gstatic\.com\/faviconV2.*url=https:\/\/acme\.io$/)
  assert.match(resolveHuntOgLogoUrl(null, 'acme.io'), /url=https:\/\/acme\.io$/)
  assert.equal(resolveHuntOgLogoUrl(null, null), '')
  assert.equal('logoUrl' in normalizeHuntOgProps({ name: 'zeta' }), false)
  assert.equal(normalizeHuntOgProps({ name: 'zeta' }).initial, 'Z')
})

test('Hunt OG: page and island are wired with nuxt-og-image', () => {
  const page = readFileSync(resolve(projectRoot, 'pages/hunt/og/[slug].vue'), 'utf8')
  assert.match(page, /defineOgImageComponent\('HuntLaunch'/)
  assert.match(page, /noindex/)
  const island = readFileSync(resolve(projectRoot, 'components/OgImage/HuntLaunch.vue'), 'utf8')
  assert.match(island, /FACTOSAAS\.COM/)
  assert.match(island, /FACTO HUNT/)
})
