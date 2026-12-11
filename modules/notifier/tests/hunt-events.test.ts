import { describe, it } from 'node:test'
import assert from 'node:assert'
import { MemoryStorageProvider } from '../server/db/memory.storage'
import { TelegramClient } from '../server/services/telegram.client'
import { AntiSpamService } from '../server/services/anti-spam.service'
import {
  HuntNotifierService,
  selectHuntVotesThreshold,
  nextSilenceEnd,
  type HuntLaunchLoader,
  type HuntVotesLoader
} from '../server/services/hunt-notifier.service'
import { notifyNewStartupUnlessHunt } from '../server/services/hunt-new-startup.guard'
import { renderHuntLaunchMessage, buildSaasOgImageUrl, buildHuntOgImageUrl } from '../server/services/formatters/hunt.templates'
import type { HuntLaunchPayload } from '../types'

class FakeTelegram {
  messages: Array<{ text: string }> = []
  photos: Array<{ photoUrl: string; caption?: string }> = []
  failPhotoUrls = new Set<string>()
  private id = 100
  getDefaultChannelId() { return '@facto_test' }
  isDryRun() { return true }
  async sendMessage(o: { text: string }) { this.messages.push({ text: o.text }); return { message_id: ++this.id, date: 0, chat: { id: 0, type: 'channel' } } }
  async sendPhoto(o: { photoUrl: string; caption?: string }) {
    if (this.failPhotoUrls.has(o.photoUrl)) throw new Error('wrong file identifier')
    this.photos.push({ photoUrl: o.photoUrl, caption: o.caption })
    return { message_id: ++this.id, date: 0, chat: { id: 0, type: 'channel' } }
  }
}

const launches: HuntLaunchLoader = {
  async loadLaunch(entryId: string): Promise<HuntLaunchPayload | null> {
    if (entryId === 'missing') return null
    return { entryId, saasId: `saas-${entryId}`, name: `App ${entryId}`, slug: `app-${entryId}`, tagline: 'La mejor app para lanzar', category: 'Productividad', imageUrl: `https://cdn.test/${entryId}.webp` }
  }
}
const votes: HuntVotesLoader = { async loadEntry(entryId: string) { return { name: `App ${entryId}`, slug: `app-${entryId}` } } }

function setup(opts: { now?: () => Date; silence?: boolean } = {}) {
  const storage = new MemoryStorageProvider()
  const tg = new FakeTelegram()
  const service = new HuntNotifierService({
    storage,
    telegramClient: tg as unknown as TelegramClient,
    antiSpam: new AntiSpamService({ ignoreSilenceHours: !opts.silence }),
    launchLoader: launches,
    votesLoader: votes,
    now: opts.now,
    autoFlushTimers: false
  })
  return { storage, tg, service }
}

describe('Facto Hunt reactive notifications', () => {
  it('hunt_launch is idempotent per entry (hunt_launch:<entryId>)', async () => {
    const { tg, service, storage } = setup()
    const first = await service.notifyHuntLaunch('e1')
    const second = await service.notifyHuntLaunch('e1')
    assert.strictEqual(first.status, 'sent')
    assert.strictEqual(second.status, 'duplicate')
    assert.strictEqual(tg.photos.length, 1)
    assert.strictEqual(tg.photos[0].photoUrl, buildHuntOgImageUrl('app-e1', 0))
    assert.match(tg.photos[0].photoUrl, /\/__og-image__\/image\/hunt\/og\/app-e1\/og\.png\?v=0$/)
    assert.match(tg.photos[0].caption!, /App e1/)
    assert.match(tg.photos[0].caption!, /Productividad/)
    assert.match(tg.photos[0].caption!, /\/hunt\?entry=app-e1&amp;utm_source=telegram|\/hunt\?entry=app-e1&utm_source=telegram/)
    const events = await storage.getRecentEventsByType('hunt_launch', '1970-01-01')
    assert.deepStrictEqual(events.map(e => e.dedupeKey), ['hunt_launch:e1'])
  })

  it('falls back from the Hunt OG to the first capture, the profile OG and then text', async () => {
    const { tg, service } = setup()
    tg.failPhotoUrls.add(buildHuntOgImageUrl('app-e2', 0))
    await service.notifyHuntLaunch('e2')
    assert.strictEqual(tg.photos[0].photoUrl, 'https://cdn.test/e2.webp')

    tg.failPhotoUrls.add(buildHuntOgImageUrl('app-e3', 0))
    tg.failPhotoUrls.add('https://cdn.test/e3.webp')
    await service.notifyHuntLaunch('e3')
    assert.strictEqual(tg.photos[1].photoUrl, buildSaasOgImageUrl('app-e3'))
    assert.match(tg.photos[1].photoUrl, /\/__og-image__\/image\/saas\/app-e3\/og\.png$/)

    tg.failPhotoUrls.add(buildHuntOgImageUrl('app-e4', 0))
    tg.failPhotoUrls.add('https://cdn.test/e4.webp')
    tg.failPhotoUrls.add(buildSaasOgImageUrl('app-e4'))
    await service.notifyHuntLaunch('e4')
    assert.strictEqual(tg.messages.length, 1)
    assert.match(tg.messages[0].text, /App e4/)
  })

  it('buildHuntOgImageUrl adds a stable ?v=<votes> cache-buster without NaN', () => {
    assert.match(buildHuntOgImageUrl('my app', 42), /\/__og-image__\/image\/hunt\/og\/my%20app\/og\.png\?v=42$/)
    assert.match(buildHuntOgImageUrl('a', null), /\?v=0$/)
    assert.match(buildHuntOgImageUrl('a', Number.NaN), /\?v=0$/)
    assert.match(buildHuntOgImageUrl('a', 12.7), /\?v=12$/)
    assert.doesNotMatch(buildHuntOgImageUrl('a', 5), /utm_|NaN/)
  })

  it('skips entries that are not publishable', async () => {
    const { tg, service } = setup()
    const r = await service.notifyHuntLaunch('missing')
    assert.strictEqual(r.status, 'skipped')
    assert.strictEqual(tg.photos.length + tg.messages.length, 0)
  })

  it('selects only the highest threshold when a vote crosses several', async () => {
    assert.strictEqual(selectHuntVotesThreshold(9, 10), 10)
    assert.strictEqual(selectHuntVotesThreshold(9, 60), 50)
    assert.strictEqual(selectHuntVotesThreshold(10, 24), null)
    assert.strictEqual(selectHuntVotesThreshold(249, 300), 250)

    const { tg, service, storage } = setup()
    const r = await service.notifyHuntVotesMilestone({ entryId: 'v1', previousVotes: 9, votes: 60, position: 2 })
    assert.strictEqual(r.status, 'sent')
    assert.strictEqual(r.threshold, 50)
    assert.strictEqual(tg.photos.length, 1)
    assert.strictEqual(tg.photos[0].photoUrl, buildHuntOgImageUrl('app-v1', 60))
    assert.match(tg.photos[0].photoUrl, /\/hunt\/og\/app-v1\/og\.png\?v=60$/)
    assert.match(tg.photos[0].caption!, /50 votos/)
    assert.match(tg.photos[0].caption!, /#2/)
    const keys = (await storage.getRecentEventsByType('hunt_votes_milestone', '1970-01-01')).map(e => e.dedupeKey)
    assert.deepStrictEqual(keys, ['hunt_votes:v1:50'])

    const again = await service.notifyHuntVotesMilestone({ entryId: 'v1', previousVotes: 49, votes: 50 })
    assert.strictEqual(again.status, 'duplicate')
    assert.strictEqual(tg.photos.length, 1)
  })

  it('votes milestones count towards the daily milestone cap', async () => {
    const { tg, service, storage } = setup()
    storage.countSentMilestonesToday = async () => 999
    const r = await service.notifyHuntVotesMilestone({ entryId: 'v2', previousVotes: 9, votes: 10 })
    assert.strictEqual(r.status, 'skipped')
    assert.match(r.skipReason!, /Daily milestone cap/)
    assert.strictEqual(tg.photos.length, 0)
  })

  it('groups launches beyond 3 per hour into a single message', async () => {
    let shift = 0
    const { tg, service, storage } = setup({ now: () => new Date(Date.now() + shift) })
    const results = []
    for (const id of ['g1', 'g2', 'g3', 'g4', 'g5']) results.push(await service.notifyHuntLaunch(id))
    assert.deepStrictEqual(results.map(r => r.status), ['sent', 'sent', 'sent', 'held', 'held'])
    assert.strictEqual(results[3].scheduledFor, results[4].scheduledFor)
    assert.strictEqual(tg.photos.length, 3)

    // Nothing is sent before the grouping window closes
    let flushed = await service.flushDueHuntEvents()
    assert.strictEqual(flushed.sent, 0)

    // Window closes: memory storage filters by real time, so move the held events into the past
    shift = 61 * 60_000
    for (const e of await storage.getRecentEventsByType('hunt_launch', '1970-01-01')) {
      if (e.status === 'pending') e.scheduledFor = new Date(Date.now() - 1000).toISOString()
    }
    flushed = await service.flushDueHuntEvents()
    assert.strictEqual(flushed.sent, 2)
    assert.strictEqual(tg.messages.length, 1)
    assert.match(tg.messages[0].text, /2 nuevos lanzamientos/)
    assert.match(tg.messages[0].text, /App g4/)
    assert.match(tg.messages[0].text, /App g5/)
    const statuses = (await storage.getRecentEventsByType('hunt_launch', '1970-01-01')).map(e => e.status)
    assert.ok(statuses.every(s => s === 'sent'))
  })

  it('defers launches and milestones to 07:00 America/Bogota during quiet hours', async () => {
    // 2026-11-25T08:00Z = 03:00 in Bogota (UTC-5)
    const quiet = new Date('2026-11-25T08:00:00.000Z')
    const { tg, service } = setup({ now: () => quiet, silence: true })
    const launch = await service.notifyHuntLaunch('q1')
    assert.strictEqual(launch.status, 'scheduled')
    assert.strictEqual(launch.scheduledFor, '2026-11-25T12:00:00.000Z')
    const milestone = await service.notifyHuntVotesMilestone({ entryId: 'q1', previousVotes: 24, votes: 25 })
    assert.strictEqual(milestone.status, 'scheduled')
    assert.strictEqual(milestone.scheduledFor, '2026-11-25T12:00:00.000Z')
    assert.strictEqual(tg.photos.length + tg.messages.length, 0)
    const flushed = await service.flushDueHuntEvents()
    assert.strictEqual(flushed.sent, 0)

    // 23:30 Bogota -> next day 07:00
    assert.strictEqual(nextSilenceEnd(new Date('2026-11-26T04:30:00.000Z'), 'America/Bogota').toISOString(), '2026-11-26T12:00:00.000Z')
  })

  it('works end to end in dry-run without touching the network', async () => {
    const fetchFn = (async () => { throw new Error('network must not be used in dry-run') }) as unknown as typeof fetch
    const storage = new MemoryStorageProvider()
    const client = new TelegramClient({ dryRun: true, botToken: 'x', channelId: '@test', fetchFn })
    const service = new HuntNotifierService({
      storage, telegramClient: client, antiSpam: new AntiSpamService({ ignoreSilenceHours: true }),
      launchLoader: launches, votesLoader: votes, autoFlushTimers: false
    })
    const launch = await service.notifyHuntLaunch('d1')
    const milestone = await service.notifyHuntVotesMilestone({ entryId: 'd1', previousVotes: 99, votes: 100 })
    assert.strictEqual(launch.status, 'sent')
    assert.strictEqual(milestone.status, 'sent')
    assert.ok(launch.messageId)
  })

  it('does not announce new_startup for startups that came from /hunt/submit', async () => {
    let called = 0
    const orchestrator = { notifyNewStartupReactive: async () => { called++; return { success: true } } } as any
    const hunt = await notifyNewStartupUnlessHunt('s1', orchestrator, async () => true)
    assert.match(hunt.skipReason!, /hunt_launch/)
    assert.strictEqual(called, 0)
    await notifyNewStartupUnlessHunt('s2', orchestrator, async () => false)
    assert.strictEqual(called, 1)
  })

  it('escapes HTML in launch templates', () => {
    const r = renderHuntLaunchMessage({ entryId: 'x', saasId: 'y', name: 'A<b>', slug: 'a', tagline: 'x & y', category: 'Dev' })
    assert.ok(r.valid)
    assert.match(r.text, /A&lt;b&gt;/)
    assert.match(r.text, /x &amp; y/)
  })
})

describe('Facto Hunt delivery claims and partial retries', () => {
  const enqueueLaunch = async (storage: MemoryStorageProvider, entryId: string) => {
    const payload = (await launches.loadLaunch(entryId)) as HuntLaunchPayload
    return storage.enqueueEvent<HuntLaunchPayload>({
      eventType: 'hunt_launch',
      dedupeKey: `hunt_launch:${entryId}`,
      payload,
      priority: 'high',
      status: 'pending',
      maxAttempts: 3,
      scheduledFor: new Date().toISOString()
    })
  }

  it('concurrent flushes send each due launch once (pending -> sending claim)', async () => {
    const { storage, tg, service } = setup()
    await enqueueLaunch(storage, 'c1')
    await Promise.all([service.flushDueHuntEvents(), service.flushDueHuntEvents()])
    assert.strictEqual(tg.photos.length, 1)
  })

  it('when a later launch fails, only the launches that were not sent go back to pending', async () => {
    const { storage, tg, service } = setup()
    await enqueueLaunch(storage, 'r1')
    await enqueueLaunch(storage, 'r2')
    tg.failPhotoUrls.add(buildHuntOgImageUrl('app-r2', 0))
    tg.failPhotoUrls.add('https://cdn.test/r2.webp')
    tg.failPhotoUrls.add(buildSaasOgImageUrl('app-r2'))
    tg.sendMessage = async () => { throw new Error('telegram down') }
    await service.flushDueHuntEvents()
    const events = await storage.getRecentEventsByType('hunt_launch', '1970-01-01')
    assert.strictEqual(events.find(e => e.dedupeKey === 'hunt_launch:r1')?.status, 'sent')
    assert.strictEqual(events.find(e => e.dedupeKey === 'hunt_launch:r2')?.status, 'pending')
  })
})

describe('Facto Hunt stale claim recovery', () => {
  it('releases only sending events whose claim is older than the cutoff', async () => {
    const storage = new MemoryStorageProvider()
    const saved = await storage.enqueueEvent<HuntLaunchPayload>({
      eventType: 'hunt_launch', dedupeKey: 'hunt_launch:stale1',
      payload: { entryId: 'stale1', saasId: 's', name: 'S', slug: 's', tagline: 't', category: 'c', imageUrl: null } as unknown as HuntLaunchPayload,
      priority: 'high', status: 'pending', maxAttempts: 3, scheduledFor: new Date().toISOString()
    })
    assert.ok(saved)
    assert.strictEqual(await storage.claimEvent!(saved!.id), true)
    assert.strictEqual(await storage.releaseStaleClaims!('1970-01-01T00:00:00Z'), 0)
    assert.strictEqual(await storage.releaseStaleClaims!('9999-01-01T00:00:00Z'), 1)
    const events = await storage.getRecentEventsByType('hunt_launch', '1970-01-01')
    assert.strictEqual(events[0].status, 'pending')
  })
})
