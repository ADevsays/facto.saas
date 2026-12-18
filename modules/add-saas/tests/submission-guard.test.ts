import assert from 'node:assert/strict'
import test from 'node:test'
import {
  domainWithParents,
  emailDomain,
  isPublicEmailDomain,
  normalizeEmailDomain,
  normalizeFounderEmail,
  registrableDomain
} from '../utils/email-domain.ts'
import { huntTaglineProblem, normalizeHuntTagline } from '../../hunt/utils/tagline.ts'

test('emailDomain returns the canonical domain after the last @', () => {
  assert.equal(emailDomain('Texas.Dental@ThereIsNoMoat.fyi '), 'thereisnomoat.fyi')
  assert.equal(emailDomain('sin-arroba'), '')
})

test('domain normalisation closes trailing-dot, invisible, fullwidth and IDN variants', () => {
  assert.equal(normalizeEmailDomain('thereisnomoat.fyi.'), 'thereisnomoat.fyi')
  assert.equal(normalizeEmailDomain('thereisnomoat.fyi...'), 'thereisnomoat.fyi')
  assert.equal(normalizeEmailDomain('there\u200Bisnomoat.fyi'), 'thereisnomoat.fyi')
  assert.equal(normalizeEmailDomain('ＴＨＥＲＥＩＳＮＯＭＯＡＴ.fyi'), 'thereisnomoat.fyi')
  assert.equal(normalizeEmailDomain('café.com'), 'xn--caf-dma.com')
  assert.equal(normalizeEmailDomain('localhost'), '')
  assert.equal(normalizeEmailDomain('bad_domain.com'), '')
  assert.equal(normalizeEmailDomain('-a.com'), '')
  assert.equal(normalizeEmailDomain('a'.repeat(64) + '.com'), '')
  assert.equal(normalizeEmailDomain('acme.123'), '')
})

test('founder email requires exactly one @ and rejects recipient lists', () => {
  assert.deepEqual(normalizeFounderEmail(' Hola@Acme.COM. '), { email: 'hola@acme.com', domain: 'acme.com' })
  assert.equal(normalizeFounderEmail('a@b@acme.com'), null)
  assert.equal(normalizeFounderEmail('v1@a.com,v2@b.com'), null)
  assert.equal(normalizeFounderEmail('v1@a.com v2@b.com'), null)
  assert.equal(normalizeFounderEmail('"x"@acme.com'), null)
  assert.equal(normalizeFounderEmail('x'), null)
  assert.equal(normalizeFounderEmail(''), null)
  assert.equal(normalizeFounderEmail(undefined), null)
  assert.equal(normalizeFounderEmail('.a@acme.com'), null)
  assert.equal(normalizeFounderEmail('a..b@acme.com'), null)
})

test('registrableDomain groups subdomains under their main domain', () => {
  assert.equal(registrableDomain('thereisnomoat.fyi'), 'thereisnomoat.fyi')
  assert.equal(registrableDomain('a.b.thereisnomoat.fyi'), 'thereisnomoat.fyi')
  assert.equal(registrableDomain('mail.acme.com.co'), 'acme.com.co')
  assert.equal(registrableDomain('acme.co.uk'), 'acme.co.uk')
  assert.equal(registrableDomain('x.gmail.com'), 'gmail.com')
})

test('public mail providers are recognised by exact match only', () => {
  assert.equal(isPublicEmailDomain('gmail.com'), true)
  assert.equal(isPublicEmailDomain('hotmail.com.ar'), true)
  assert.equal(isPublicEmailDomain('mail.gmail.com'), false)
  assert.equal(isPublicEmailDomain('gmail.com.evil.io'), false)
  assert.equal(isPublicEmailDomain('acme.com'), false)
})

test('domainWithParents lists the domain and its parents without the bare TLD', () => {
  assert.deepEqual(domainWithParents('a.b.thereisnomoat.fyi'), ['a.b.thereisnomoat.fyi', 'b.thereisnomoat.fyi', 'thereisnomoat.fyi'])
  assert.deepEqual(domainWithParents('fyi'), [])
})

test('Hunt taglines reject links and bare domains but keep tech names', () => {
  assert.equal(huntTaglineProblem('corto'), 'length')
  assert.equal(huntTaglineProblem('Visita https://evil.example ya'), 'link')
  assert.equal(huntTaglineProblem('Entra en www.oferta-gratis.net hoy'), 'link')
  assert.equal(huntTaglineProblem('Gana dinero rápido en ofertas.xyz'), 'link')
  assert.equal(huntTaglineProblem('Hecho con Node.js y Vue 3.5 para equipos'), null)
  assert.equal(normalizeHuntTagline('  El CRM   para  inmobiliarias  '), 'El CRM para inmobiliarias')
  assert.equal(normalizeHuntTagline('Compra en tienda.shop ahora'), null)
})

test('taglineFromDescription builds a valid Hunt tagline from a website description', async () => {
  const { taglineFromDescription } = await import('../../hunt/utils/tagline.ts')
  assert.equal(
    taglineFromDescription('Family dentist in Pasadena, TX. Call us today at thepasadenatexasdentist.com for implants and cleanings.'),
    'Family dentist in Pasadena, TX'
  )
  const long = 'We provide professional air duct and dryer vent cleaning and restoration services for homes and businesses across the greater metro area with certified technicians'
  const out = taglineFromDescription(long)
  assert.ok(out && out.length <= 140 && out.length >= 10)
  assert.ok(!out!.endsWith(' '))
  assert.equal(taglineFromDescription('Visit https://x.example'), null)
  assert.equal(taglineFromDescription(null), null)
})
