import { NotifierOrchestrator } from '../server/services/notifier.orchestrator'
import { MemoryStorageProvider } from '../server/db/memory.storage'
import { TelegramClient } from '../server/services/telegram.client'
import type { VisitsDataSource } from '../server/services/visits.provider'
import type { HuntDataSource } from '../server/services/hunt-weekly.source'
import type { HuntWeeklySourceEntry } from '../server/services/detectors/hunt-weekly.detector'
import type { StartupSnapshotItem, SystemSnapshotState } from '../types'

export class MockVisits implements VisitsDataSource {
  getSourceName() { return 'mock' }
  async isAvailable() { return true }
  async getTodayVisits() { return 100 }
  async getVisitsHistory() { return {} }
  getSevenDayAverage() { return 100 }
}

export class MockHunt implements HuntDataSource {
  constructor(public entries: HuntWeeklySourceEntry[] = [], public launches = 0) {}
  async getWeekEntries() { return this.entries }
  async countLaunches() { return this.launches }
}

export function startup(i: number, extra: Partial<StartupSnapshotItem> = {}): StartupSnapshotItem {
  return {
    id: `s-${i}`, name: `Startup ${i}`, slug: `startup-${i}`, category: i % 2 ? 'Fintech' : 'IA',
    mrr: 1000 - i, revenue: 12000 - i, views: 10 * i, publishedAt: '2026-10-01T00:00:00.000Z',
    isIncognito: false, rank: i, hasVerifiedHistory: false, chargesCount: 0, subscriptionsCount: 0, ...extra
  }
}

export function state(date: string, count: number, revenue = 100000): SystemSnapshotState {
  return {
    timestamp: `${date}T23:00:00.000Z`, date,
    ranking: Array.from({ length: count }, (_, i) => startup(i + 1)),
    countries: {},
    visits: { today: 100, history: {}, maxDailyRecord: 1000 },
    global: { totalRevenue: revenue, totalStartups: count },
    sentOpportunities: {}
  }
}

export function huntEntry(i: number): HuntWeeklySourceEntry {
  return { name: `Launch ${i}`, slug: `launch-${i}`, voteScore: 50 - i, upvotes: 50 - i, downvotes: 1, comments: 2 }
}

export async function setup(opts: { lastDigest?: SystemSnapshotState; current: SystemSnapshotState; hunt?: MockHunt }) {
  const storage = new MemoryStorageProvider()
  const telegramClient = new TelegramClient({ dryRun: true })
  const sent: string[] = []
  const original = telegramClient.sendMessage.bind(telegramClient)
  telegramClient.sendMessage = (async (o: any) => { sent.push(o.text); return original(o) }) as any
  const orchestrator = new NotifierOrchestrator({
    storage, telegramClient, visitsProvider: new MockVisits(), huntSource: opts.hunt || new MockHunt(), dryRun: true
  })
  orchestrator.snapshotService.captureCurrentState = async () => JSON.parse(JSON.stringify(opts.current))
  if (opts.lastDigest) {
    await storage.saveSnapshot(opts.lastDigest, 'digest')
    await storage.saveSnapshot(opts.lastDigest, 'milestone')
  }
  return { storage, orchestrator, sent }
}
