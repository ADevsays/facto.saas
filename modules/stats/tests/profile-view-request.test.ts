import assert from 'node:assert/strict'
import test from 'node:test'
import { shouldCountProfileView } from '../../../server/lib/profileViewRequest'

test('counts an ordinary profile page request', () => {
  assert.equal(shouldCountProfileView({ 'user-agent': 'Mozilla/5.0 Chrome/130.0' }, false), true)
})

test('does not count SEO requests, crawlers or link previews', () => {
  assert.equal(shouldCountProfileView({ 'user-agent': 'Mozilla/5.0 Chrome/130.0' }, true), false)
  assert.equal(shouldCountProfileView({ 'user-agent': 'Googlebot/2.1' }, false), false)
  assert.equal(shouldCountProfileView({ 'user-agent': 'facebookexternalhit/1.1' }, false), false)
  assert.equal(shouldCountProfileView({ 'user-agent': 'Mozilla/5.0', 'sec-purpose': 'prefetch' }, false), false)
})
