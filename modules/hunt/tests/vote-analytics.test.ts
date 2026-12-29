import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { voteFailure, voteResult } from '../utils/vote-analytics'
import { huntVoteMessage } from '../utils/error-message'
import { HUNT_VOTE_EVENTS, HUNT_VOTE_SURFACES } from '../const/analytics'
import es from '../locales/es.json' with { type: 'json' }
import en from '../locales/en.json' with { type: 'json' }

const projectRoot = resolve(import.meta.dirname, '../../..')
const readProjectFile = (path: string) => readFileSync(resolve(projectRoot, path), 'utf8')

test('voteResult distinguishes added, switched and removed votes', () => {
  assert.equal(voteResult(0, 1), 'added')
  assert.equal(voteResult(0, -1), 'added')
  assert.equal(voteResult(1, -1), 'switched')
  assert.equal(voteResult(-1, 1), 'switched')
  assert.equal(voteResult(1, 0), 'removed')
  assert.equal(voteResult(-1, 0), 'removed')
  assert.equal(voteResult(0, 0), 'removed')
})

test('voteFailure reads the server code and HTTP status, and tolerates odd shapes', () => {
  assert.deepEqual(voteFailure({ statusCode: 403, data: { data: { code: 'owner_vote_forbidden' } } }), { reason: 'owner_vote_forbidden', status: 403 })
  assert.deepEqual(voteFailure({ status: 409, data: { code: 'already_voted' } }), { reason: 'already_voted', status: 409 })
  assert.deepEqual(voteFailure({ statusCode: 500 }), { reason: 'unknown', status: 500 })
  assert.deepEqual(voteFailure(new TypeError('Failed to fetch')), { reason: 'network_error', status: null })
  assert.deepEqual(voteFailure(null), { reason: 'network_error', status: null })
  assert.deepEqual(voteFailure('boom'), { reason: 'network_error', status: null })
  assert.deepEqual(voteFailure({ statusCode: '403', data: { code: 7 } }), { reason: 'network_error', status: null })
})

test('huntVoteMessage maps vote codes to localized messages in ES and EN', () => {
  assert.equal(huntVoteMessage({ data: { data: { code: 'owner_vote_forbidden' } } }, es), '')
  assert.equal(huntVoteMessage({ data: { data: { code: 'owner_vote_forbidden' } } }, en), '')
  assert.equal('error_owner_vote' in es, false)
  assert.equal('error_owner_vote' in en, false)
  assert.equal(huntVoteMessage({ data: { code: 'already_voted' } }, es), es.vote_already_voted)
  assert.equal(huntVoteMessage({ data: { code: 'already_voted' } }, en), en.vote_already_voted)
  assert.equal(huntVoteMessage({ data: { code: 'rate_limited' } }, es), es.error_rate_limited)
  assert.equal(huntVoteMessage({ data: { data: { code: 'entry_not_found' } } }, en), en.error_entry_not_found)
  assert.equal(huntVoteMessage({ statusCode: 500 }, es), es.error_vote)
  assert.equal(huntVoteMessage(new TypeError('Failed to fetch'), en), en.error_vote)
})

test('vote analytics events and surfaces match the agreed names', () => {
  assert.deepEqual({ ...HUNT_VOTE_EVENTS }, {
    promptViewed: 'hunt_vote_prompt_viewed',
    clicked: 'hunt_vote_clicked',
    changed: 'hunt_vote_changed',
    failed: 'hunt_vote_failed'
  })
  assert.deepEqual([...HUNT_VOTE_SURFACES], ['home_latest', 'hunt_today', 'hunt_all', 'hunt_week', 'profile'])
})

test('SaasHeaderSection mounts HuntProfileVote as the first item of the buttons row', () => {
  const header = readProjectFile('modules/visuals/sections/SaasHeaderSection.vue')
  assert.match(header, /import HuntProfileVote from '~\/modules\/hunt\/components\/HuntProfileVote\.vue'/)
  assert.match(header, /<div class="flex flex-wrap items-center gap-3">\s*<HuntProfileVote v-if="hunt" :hunt="hunt" :slug="String\(route\.params\.slug \|\| ''\)" \/>/)
})

test('the owner sees the vote disabled in every section and on the profile, with no message', () => {
  const sections = [
    'modules/hunt/sections/HuntLatestSection.vue',
    'modules/hunt/sections/HuntListSection.vue',
    'modules/hunt/sections/HuntAllSection.vue',
    'modules/hunt/sections/HuntWeekSection.vue'
  ]
  for (const file of sections) {
    const source = readProjectFile(file)
    assert.match(source, /useHuntOwnership\(\)/, file)
    assert.match(source, /:own="isOwn\(item\.saasId\) \|\| isOwn\(item\.slug\)"/, file)
    assert.match(source, /async function onVote[\s\S]*?if \(isOwn\(item\.saasId\) \|\| isOwn\(item\.slug\)\) return/, file)
  }
  const card = readProjectFile('modules/hunt/components/HuntCard.vue')
  assert.match(card, /own\?: boolean/)
  assert.match(card, /<HuntVoteControl :item="item" :pending="pending" :own="own"/)
  const control = readProjectFile('modules/hunt/components/HuntVoteControl.vue')
  assert.match(control, /:disabled="pending \|\| own"/)
  assert.match(control, /own && 'opacity-40 cursor-not-allowed'/)
  assert.match(control, /:class="\{ 'group-hover:-translate-y-0\.5': !own \}"/)
  const profile = readProjectFile('modules/hunt/components/HuntProfileVote.vue')
  assert.match(profile, /slug\?: string/)
  assert.match(profile, /const own = computed\(\(\) => isOwn\(props\.slug\)\)/)
  assert.equal((profile.match(/:disabled="busy \|\| own"/g) || []).length, 2)
  assert.match(profile, /async function cast\(value: 1 \| -1\) \{\s*if \(own\.value\) return/)
  assert.equal(readProjectFile('modules/hunt/composables/useHuntOwnership.ts').includes('error_owner_vote'), false)
})

test('each Hunt section passes its vote surface to the vote and prompt composables', () => {
  const expected: Record<string, string> = {
    'modules/hunt/sections/HuntLatestSection.vue': 'home_latest',
    'modules/hunt/sections/HuntListSection.vue': 'hunt_today',
    'modules/hunt/sections/HuntAllSection.vue': 'hunt_all',
    'modules/hunt/sections/HuntWeekSection.vue': 'hunt_week',
    'modules/hunt/components/HuntProfileVote.vue': 'profile'
  }
  for (const [file, surface] of Object.entries(expected)) {
    const source = readProjectFile(file)
    assert.match(source, new RegExp(`useHuntVote\\('${surface}'\\)`), file)
    if (file.endsWith('HuntProfileVote.vue')) {
      assert.match(source, new RegExp(`useHuntVotePrompt\\('${surface}', root\\)`), file)
    } else {
      assert.match(source, new RegExp(`useHuntVotePrompt\\('${surface}', root,`), file)
    }
  }
})

test('the vote composable captures clicked, changed and failed events with the surface', () => {
  const composable = readProjectFile('modules/hunt/composables/useHuntVote.ts')
  assert.match(composable, /track\(HUNT_VOTE_EVENTS\.clicked, \{ entry_id: item\.entryId, value, surface, vote_before: before \}\)/)
  assert.match(composable, /track\(HUNT_VOTE_EVENTS\.changed, \{[^}]*surface, result: voteResult\(before, result\.viewerVote\), duration_ms/)
  assert.match(composable, /track\(HUNT_VOTE_EVENTS\.failed, \{[^}]*surface, reason: failure\.reason, status: failure\.status, duration_ms/)
  assert.match(composable, /throw error/)
})

test('vote analytics send no personal data (no device, email, or identity in event properties)', () => {
  const composable = readProjectFile('modules/hunt/composables/useHuntVote.ts')
  const tracked = composable.match(/track\(HUNT_VOTE_EVENTS\.\w+, \{[^}]*\}\)/g) || []
  assert.equal(tracked.length, 3)
  for (const call of tracked) assert.doesNotMatch(call, /device|email|actor|token/)
})
