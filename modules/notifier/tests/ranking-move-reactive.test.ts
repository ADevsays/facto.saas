import { describe, it } from 'node:test'
import assert from 'node:assert'
import { notifyRankingMoveReactive, type RankingMoveQueries, type RankedStartupInfo } from '../server/services/ranking-move-notifier.service'
import { MemoryStorageProvider } from '../server/db/memory.storage'

interface Row { id: string; name: string; mrr: number | null; publishedAt: string; status?: string; incognito?: boolean }

/** In-memory fake reproducing the public order: mrr DESC NULLS LAST, published_at ASC. */
function fakeQueries(rows: Row[], opts: { fail?: boolean } = {}): RankingMoveQueries {
  const ranked = (excludeId: string) => rows.filter(r => r.id !== excludeId && (r.status ?? 'published') === 'published' && !r.incognito && r.mrr !== null)
  const ahead = (r: Row, mrr: number, p: string | null) => (r.mrr as number) > mrr || (r.mrr === mrr && p !== null && r.publishedAt < p)
  return {
    async getStartup(id): Promise<RankedStartupInfo | null> {
      if (opts.fail) throw new Error('DB down')
      const r = rows.find(x => x.id === id)
      return r ? { id: r.id, name: r.name, slug: r.id, status: r.status ?? 'published', isIncognito: !!r.incognito, publishedAt: r.publishedAt } : null
    },
    async countAhead({ excludeId, mrr, publishedAt }) {
      return ranked(excludeId).filter(r => ahead(r, mrr, publishedAt)).length
    },
    async findNextBehind({ excludeId, mrr, publishedAt }) {
      const behind = ranked(excludeId).filter(r => !ahead(r, mrr, publishedAt))
        .sort((a, b) => (b.mrr as number) - (a.mrr as number) || a.publishedAt.localeCompare(b.publishedAt))
      return behind[0]?.name ?? null
    }
  }
}

function sender() {
  const sent: string[] = []
  return { sent, client: { getDefaultChannelId: () => 'test', sendMessage: async ({ text }: any) => { sent.push(text); return { message_id: sent.length } } } }
}

/** 20 startups: s1 mrr 2000, s2 1900, ... s20 100 */
function baseRows(): Row[] {
  return Array.from({ length: 20 }, (_, i) => ({ id: `s${i + 1}`, name: `Startup ${i + 1}`, mrr: 2000 - i * 100, publishedAt: `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z` }))
}

function setMrr(rows: Row[], id: string, mrr: number) { rows.find(r => r.id === id)!.mrr = mrr }

describe('notifyRankingMoveReactive', () => {
  it('notifies a climb inside the Top 10 with overtaken startup', async () => {
    const rows = baseRows(); setMrr(rows, 's8', 1750) // s8 (rank 8, 1300) -> 1750: rank 4, overtakes s4 (1700)
    const storage = new MemoryStorageProvider(); const { sent, client } = sender()
    const res = await notifyRankingMoveReactive({ startupId: 's8', oldMrr: 1300, newMrr: 1750 }, { queries: fakeQueries(rows), storage, telegramClient: client })
    assert.strictEqual(res.notified, true)
    assert.strictEqual(res.previousRank, 8)
    assert.strictEqual(res.newRank, 4)
    assert.strictEqual(sent.length, 1)
    assert.ok(sent[0].includes('Startup 4'), 'mentions overtaken startup')
  })

  it('does not notify a climb that stays outside the Top 10', async () => {
    const rows = baseRows(); setMrr(rows, 's18', 1050) // 300 -> 1050: rank 11
    const { sent, client } = sender()
    const res = await notifyRankingMoveReactive({ startupId: 's18', oldMrr: 300, newMrr: 1050 }, { queries: fakeQueries(rows), storage: new MemoryStorageProvider(), telegramClient: client })
    assert.strictEqual(res.notified, false)
    assert.strictEqual(res.newRank, 11)
    assert.strictEqual(sent.length, 0)
  })

  it('does not notify a drop', async () => {
    const rows = baseRows(); setMrr(rows, 's2', 1000)
    const { sent, client } = sender()
    const res = await notifyRankingMoveReactive({ startupId: 's2', oldMrr: 1900, newMrr: 1000 }, { queries: fakeQueries(rows), storage: new MemoryStorageProvider(), telegramClient: client })
    assert.strictEqual(res.notified, false)
    assert.strictEqual(sent.length, 0)
  })

  it('flags a jump from outside the Top 10 straight into the Top 3', async () => {
    const rows = baseRows(); setMrr(rows, 's15', 1950) // 600 -> 1950: rank 2
    const storage = new MemoryStorageProvider(); const { sent, client } = sender()
    let captured: any = null
    const orig = storage.enqueueEvent.bind(storage)
    storage.enqueueEvent = async (e: any) => { captured = e; return orig(e) }
    const res = await notifyRankingMoveReactive({ startupId: 's15', oldMrr: 600, newMrr: 1950 }, { queries: fakeQueries(rows), storage, telegramClient: client })
    assert.strictEqual(res.notified, true)
    assert.strictEqual(res.newRank, 2)
    assert.strictEqual(captured.dedupeKey, 'ranking_move:s15:2')
    const move = captured.payload.moves[0]
    assert.strictEqual(move.previousRank, 15)
    assert.strictEqual(move.isNewTop3, true)
    assert.strictEqual(move.isNewTop10, true)
    assert.strictEqual(move.overtookName, 'Startup 2')
    assert.strictEqual(sent.length, 1)
  })

  it('is idempotent for the same startup and new rank', async () => {
    const rows = baseRows(); setMrr(rows, 's8', 1750)
    const storage = new MemoryStorageProvider(); const { sent, client } = sender()
    const deps = { queries: fakeQueries(rows), storage, telegramClient: client }
    const first = await notifyRankingMoveReactive({ startupId: 's8', oldMrr: 1300, newMrr: 1750 }, deps)
    const second = await notifyRankingMoveReactive({ startupId: 's8', oldMrr: 1300, newMrr: 1750 }, deps)
    assert.strictEqual(first.notified, true)
    assert.strictEqual(second.notified, false)
    assert.match(second.skipReason || '', /idempotent/)
    assert.strictEqual(sent.length, 1)
  })

  it('fails silently when the DB errors', async () => {
    const { sent, client } = sender()
    const origErr = console.error; console.error = () => {}
    try {
      const res = await notifyRankingMoveReactive({ startupId: 's1', oldMrr: 10, newMrr: 5000 }, { queries: fakeQueries(baseRows(), { fail: true }), storage: new MemoryStorageProvider(), telegramClient: client })
      assert.strictEqual(res.notified, false)
      assert.strictEqual(res.skipReason, 'DB down')
    } finally { console.error = origErr }
    assert.strictEqual(sent.length, 0)
  })
})
