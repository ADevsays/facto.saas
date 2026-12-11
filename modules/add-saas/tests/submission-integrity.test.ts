import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import {
  findMissingCategorySlugs,
  normalizeCategorySlugs,
  normalizeWebsiteUrl,
  resetProviderCredentials,
  SingleFlight
} from '../utils/submission.ts'

const projectRoot = resolve(import.meta.dirname, '../../..')
const readProjectFile = (path: string) => readFileSync(resolve(projectRoot, path), 'utf8')

const connectionArea = readProjectFile('modules/add-saas/components/AddSaasConnectionArea.vue')
const form = readProjectFile('modules/add-saas/composables/useAddSaasForm.ts')
const publishEndpoint = readProjectFile('modules/add-saas/server/api/publish.post.ts')
const service = readProjectFile('modules/add-saas/server/services/saas.service.ts')
const migration = readProjectFile('server/db/saas_submission_integrity.sql')
const migrationTest = readProjectFile('server/db/saas_submission_integrity.test.sql')

test('switching provider clears credentials before Whop or Mercado Pago can submit them', () => {
  const clearedForWhop = resetProviderCredentials('stripe', 'whop')
  const clearedForMercadoPago = resetProviderCredentials('stripe', 'mercadopago')

  assert.deepEqual(clearedForWhop, { rawApiKey: '', companyId: '', stripeProductId: '', stripeProducts: [] })
  assert.deepEqual(clearedForMercadoPago, { rawApiKey: '', companyId: '', stripeProductId: '', stripeProducts: [] })
  assert.match(connectionArea, /watch\(\(\) => props\.provider/)
  assert.match(connectionArea, /apiKey\.value = ''/)
  assert.match(connectionArea, /stripeProducts\.value = cleared\.stripeProducts/)
})

test('category lists reject empty and duplicate slugs and require every requested slug to exist', () => {
  assert.deepEqual(normalizeCategorySlugs(['ai', 'payments']), ['ai', 'payments'])
  assert.throws(() => normalizeCategorySlugs(['ai', '', 'payments']), /must not be empty/)
  assert.throws(() => normalizeCategorySlugs(['ai', 'ai']), /must not contain duplicates/)
  assert.deepEqual(findMissingCategorySlugs(['ai', 'inexistente'], [{ slug: 'ai' }]), ['inexistente'])
  assert.match(publishEndpoint, /matchedCategories\.length !== requestedCategorySlugs\.length/)
  assert.match(publishEndpoint, /Categories not found: \$\{missingSlugs\.join\(', '\)\}/)
})

test('canonical URLs with query-string filter characters are compared as values, never PostgREST grammar', () => {
  const url = normalizeWebsiteUrl('example.test/path/?query=100%25,foo(bar)&source=ad#fragment')

  assert.equal(url, 'https://example.test/path/?query=100%25,foo(bar)&source=ad')
  assert.match(service, /\.eq\('website_url', websiteUrl\)/)
  assert.doesNotMatch(service, /\.or\(`website_url\.ilike/)
})

test('two simultaneous frontend submissions share one request and the database migration enforces a second line of defense', async () => {
  const gate = new SingleFlight<void>()
  let calls = 0
  let release: (() => void) | undefined
  const paused = new Promise<void>(resolve => { release = resolve })
  const submit = async () => {
    calls += 1
    await paused
  }

  const first = gate.run(submit)
  const second = gate.run(submit)

  assert.strictEqual(first, second)
  await Promise.resolve()
  assert.equal(calls, 1)
  release?.()
  await first

  assert.match(form, /const submitGate = new SingleFlight<void>\(\)/)
  assert.match(form, /return submitGate\.run\(async \(\) =>/)
  assert.match(service, /\.rpc\('save_saas_entry_with_relations'/)
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS saas_entries_public_slug_unique_idx/)
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS saas_entries_public_website_url_unique_idx/)
  assert.match(service, /error\?\.code === '23505'/)
})

test('relation-write failures are contained in the transactional RPC for creates and edits', () => {
  assert.match(migration, /BEGIN;/)
  assert.match(migration, /UPDATE public\.saas_entries/)
  assert.match(migration, /INSERT INTO public\.saas_entries/)
  assert.match(migration, /DELETE FROM public\.saas_categories/)
  assert.match(migration, /INSERT INTO public\.saas_categories/)
  assert.match(migration, /DELETE FROM public\.saas_countries/)
  assert.match(migration, /INSERT INTO public\.saas_countries/)
  assert.match(migration, /COMMIT;/)
  assert.doesNotMatch(service, /from\('saas_categories'\)\.delete/)
  assert.doesNotMatch(service, /from\('saas_countries'\)\.delete/)
  assert.match(migrationTest, /Expected a category foreign-key error while creating/)
  assert.match(migrationTest, /Create left an entry after its category write failed/)
  assert.match(migrationTest, /Expected a country foreign-key error while creating/)
  assert.match(migrationTest, /Create left an entry after its country write failed/)
  assert.match(migrationTest, /Expected a category foreign-key error while editing/)
  assert.match(migrationTest, /Edit left partial entry or relationship changes/)
  assert.match(migrationTest, /Expected a country foreign-key error while editing/)
  assert.match(migrationTest, /Country edit left partial entry or relationship changes/)
})

test('a duplicate registration returns a generic conflict without serializing the existing startup', () => {
  assert.match(service, /statusCode: 409, message: 'A startup with these details already exists\. Sign in with the founder email to manage it\.'/)
  assert.match(service, /const isDuplicateRegistration = !body\.id && !!existingEntry/)
  assert.doesNotMatch(service, /if \(isDuplicateRegistration\) \{\s*entry = existingEntry/)
})
