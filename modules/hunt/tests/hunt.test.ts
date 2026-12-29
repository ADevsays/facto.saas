import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { filterHuntComment } from '../server/services/comment-filter.service'
import { huntErrorMessage } from '../utils/error-message'
import es from '../locales/es.json' with { type: 'json' }
import en from '../locales/en.json' with { type: 'json' }

const projectRoot = resolve(import.meta.dirname, '../../..')
const readProjectFile = (path: string) => readFileSync(resolve(projectRoot, path), 'utf8')

test('comment filter normalizes unicode, strips control characters, and enforces length', () => {
  assert.equal(filterHuntComment('').decision, 'reject')
  assert.equal(filterHuntComment('a').decision, 'reject')
  assert.equal(filterHuntComment('a'.repeat(2001)).decision, 'reject')
  assert.equal(filterHuntComment('a'.repeat(2001)).reason, 'too_long')

  const valid = filterHuntComment('  Gran producto​\n\n\n\ncon valor real  ')
  assert.equal(valid.decision, 'allow')
  assert.equal(valid.normalizedBody, 'Gran producto\n\n\ncon valor real')
})

test('comment filter rejects excessive links, duplicates, secrets, and personal data', () => {
  const tooManyLinks = filterHuntComment('Visita https://a.com y https://b.com y también example.io')
  assert.equal(tooManyLinks.decision, 'reject')
  assert.equal(tooManyLinks.reason, 'too_many_links')

  const duplicate = filterHuntComment('Excelente lanzamiento!', ['excelente lanzamiento!'])
  assert.equal(duplicate.decision, 'reject')
  assert.equal(duplicate.reason, 'duplicate')

  const secret = filterHuntComment('mi api_key = sk_live_123456789')
  assert.equal(secret.decision, 'reject')
  assert.equal(secret.reason, 'personal_data')

  const email = filterHuntComment('escríbeme a founder@example.com para más info')
  assert.equal(email.decision, 'reject')
  assert.equal(email.reason, 'personal_data')
})

test('comment filter sends profanity and mechanical repetition to pending_review', () => {
  const profanity = filterHuntComment('Esto es una mierda total')
  assert.equal(profanity.decision, 'review')
  assert.equal(profanity.reason, 'profanity')

  const repeated = filterHuntComment('hola hola hola hola hola mundo')
  assert.equal(repeated.decision, 'review')
  assert.equal(repeated.reason, 'spam')
})

test('ES and EN Hunt locale files have identical keys and non-empty translations', () => {
  const esKeys = Object.keys(es).sort()
  const enKeys = Object.keys(en).sort()
  assert.deepEqual(esKeys, enKeys)
  const flatten = (value: unknown) => (Array.isArray(value) ? value.join(' ') : String(value))
  for (const key of esKeys) {
    assert.ok(flatten((es as Record<string, unknown>)[key]).trim().length > 0, `Empty ES key: ${key}`)
    assert.ok(flatten((en as Record<string, unknown>)[key]).trim().length > 0, `Empty EN key: ${key}`)
  }
})

test('huntErrorMessage maps error codes to localized strings', () => {
  assert.equal(
    huntErrorMessage({ data: { data: { code: 'rate_limited' } } }, es),
    es.error_rate_limited
  )
  assert.equal(
    huntErrorMessage({ data: { code: 'image_cannot_be_optimized' } }, en),
    en.error_image_optimization
  )
  assert.equal(
    huntErrorMessage({ data: { code: 'unknown_code' } }, es),
    es.error_generic
  )
})

test('Hunt storage and API contracts use Supabase Storage saas_logos under hunt/ without AWS SDK', () => {
  const mediaStorage = readProjectFile('modules/hunt/server/services/media-storage.service.ts')
  const maintenance = readProjectFile('modules/hunt/server/api/hunt/maintenance.ts')
  const pkg = readProjectFile('package.json')

  assert.match(mediaStorage, /HUNT_MEDIA_BUCKET = 'saas_logos'/)
  assert.match(mediaStorage, /const root = `hunt\/\$\{saasId\}\/\$\{mediaId\}`/)
  assert.match(maintenance, /listHuntObjects\('hunt\/'/)
  assert.doesNotMatch(pkg, /@aws-sdk/)
})

test('predictVote mirrors hunt_cast_vote deltas', async () => {
  const { predictVote } = await import('../utils/vote-delta')
  const base = { viewerVote: 0 as const, score: 3, upvotes: 4, downvotes: 1 }
  const up = predictVote(base, 1)
  assert.deepEqual(up, { viewerVote: 1, score: 4, upvotes: 5, downvotes: 1 })
  assert.deepEqual(predictVote(up, 1), base)
  const down = predictVote(up, -1)
  assert.equal(down.score, up.score - 2)
  assert.equal(predictVote(down, 1).score, down.score + 2)
})

test('vote endpoint derives the voter key from the server actor, sends it to the RPC, and reports already_voted as 409', () => {
  const vote = readProjectFile('modules/hunt/server/api/hunt/entries/[id]/vote.put.ts')
  assert.match(vote, /getHuntVoterKey\(event, actorId\)/)
  assert.doesNotMatch(vote, /body\.device/)
  assert.match(vote, /p_voter_key: voterKey/)
  assert.match(vote, /statusCode: 409[\s\S]*code: 'already_voted'/)
})

test('voter key is an HMAC of the server actor id, never of a client-supplied value, and never stored in clear', () => {
  const keyService = readProjectFile('modules/hunt/server/services/voter-key.service.ts')
  assert.match(keyService, /createHmac\('sha256', secret\)/)
  assert.match(keyService, /hunt-voter:v2\|\$\{actorId\}/)
  assert.doesNotMatch(keyService, /device/)
})

test('vote endpoint enforces a daily cap per actor and IP, so client-side identity changes cannot raise the vote volume without limit', () => {
  const vote = readProjectFile('modules/hunt/server/api/hunt/entries/[id]/vote.put.ts')
  assert.match(vote, /enforceHuntLimit\(event, actorId, 'vote-day', 20, 20, 24 \* 60 \* 60\)/)
  assert.ok(vote.indexOf("'vote-day'") > vote.indexOf('getHuntActor(event, true)'), 'the daily cap uses the server actor')
})

test('maintenance returns 503 only when a Supabase step actually fails (every error branch is braced)', () => {
  const maintenance = readProjectFile('modules/hunt/server/api/hunt/maintenance.ts')
  const branches = maintenance.match(/if \((error|rateError|mediaError)\) \{[\s\S]*?\n  \}/g) || []
  assert.equal(branches.length, 3)
  for (const branch of branches) assert.match(branch, /throw createError\(\{ statusCode: 503/)
})

test('client sends the device fingerprint with each vote and reverts the optimistic change on failure', () => {
  const composable = readProjectFile('modules/hunt/composables/useHuntVote.ts')
  const fingerprint = readProjectFile('modules/hunt/utils/device-fingerprint.ts')
  assert.match(composable, /body: \{ value, device \}/)
  assert.match(composable, /Object\.assign\(item, previous\)/)
  assert.match(fingerprint, /crypto\.subtle\.digest\('SHA-256'/)
  const fingerprintCode = fingerprint.replace(/\/\/.*$/gm, '')
  assert.doesNotMatch(fingerprintCode, /localStorage|document\.cookie|indexedDB/)
})

test('voter key migration adds a partial unique index per entry and keeps the RPC compatible', () => {
  const migration = readProjectFile('modules/hunt/server/db/migrations/20261125_hunt_votes_voter_key.sql')
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS uq_hunt_votes_entry_voter_key\s+ON hunt_votes \(entry_id, voter_key\) WHERE voter_key IS NOT NULL/)
  assert.match(migration, /p_voter_key text DEFAULT NULL/)
  assert.match(migration, /RAISE EXCEPTION 'already_voted'/)
  assert.match(migration, /WHEN unique_violation THEN/)
})

test('already_voted has a localized ES and EN message shown in the list', () => {
  const list = readProjectFile('modules/hunt/sections/HuntListSection.vue')
  assert.equal((es as Record<string, string>).vote_already_voted, 'Ya votaste este lanzamiento desde este dispositivo.')
  assert.match((en as Record<string, string>).vote_already_voted, /this device/)
  assert.match(list, /huntVoteMessage\(failure, t\.value \|\| \{\}\)/)
  assert.doesNotMatch(list, /isAlreadyVoted/)
})

test('my-votes is private, no-store, per-visitor, and never creates an actor or touches the DB without valid ids', () => {
  const endpoint = readProjectFile('modules/hunt/server/api/hunt/my-votes.get.ts')
  const http = readProjectFile('modules/hunt/server/utils/http.ts')
  assert.match(endpoint, /requireHunt\(event\)/)
  assert.match(http, /'Cache-Control': 'private, no-store, max-age=0'/)
  assert.match(endpoint, /getHuntActor\(event\)/)
  assert.doesNotMatch(endpoint, /getHuntActor\(event, true\)/)
  assert.match(endpoint, /slice\(0, MAX_IDS\)/)
  const earlyReturn = endpoint.indexOf('if (!ids.length) return')
  assert.ok(earlyReturn > -1, 'no ids means no query')
  assert.ok(earlyReturn < endpoint.indexOf('getHuntActor(event)'), 'the empty check runs before any DB access')
  assert.doesNotMatch(endpoint, /Cache-Control|s-maxage/, 'the endpoint never sets a cacheable header')
})

test('latest stays CDN-cacheable and identical for every visitor; viewer state comes from my-votes on the client', () => {
  const latest = readProjectFile('modules/hunt/server/api/hunt/latest.get.ts')
  assert.match(latest, /s-maxage=60\b/)
  assert.doesNotMatch(latest, /getHuntActor|getCookie|getQuery/)
  const section = readProjectFile('modules/hunt/sections/HuntLatestSection.vue')
  assert.match(section, /\/api\/hunt\/my-votes/)
  const sectionCode = section.replace(/\/\/.*$/gm, '')
  assert.equal((sectionCode.match(/\/api\/hunt\/my-votes/g) || []).length, 1, 'one request per list load, not per item')
  assert.match(section, /huntVoteMessage\(failure, t\.value \|\| \{\}\)/)
  assert.doesNotMatch(section, /isHuntAlreadyVoted/)
})

test('shared viewer votes: confirmed votes are remembered and applied by both the home and /hunt sections', () => {
  const composable = readProjectFile('modules/hunt/composables/useHuntVote.ts')
  const shared = readProjectFile('modules/hunt/composables/useHuntViewerVotes.ts')
  assert.match(shared, /useState<Record<string, HuntKnownVote>>\('hunt-viewer-votes'/)
  assert.match(composable, /remember\(item\.entryId, \{ viewerVote: result\.viewerVote/)
  for (const file of ['modules/hunt/sections/HuntLatestSection.vue', 'modules/hunt/sections/HuntListSection.vue']) {
    assert.match(readProjectFile(file), /applyViewerVotes/, file)
  }
})
