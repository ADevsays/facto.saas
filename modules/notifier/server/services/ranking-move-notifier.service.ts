import { NOTIFIER_CONFIG } from '../../const/config'
import { renderRankingMoveMessage } from './formatters/message.templates'
import { splitMessageIntoChunks } from './formatters/html.formatter'
import type { StorageProvider } from '../db/storage.interface'
import type { RankingMovePayload } from '../../types'

/**
 * Reactive ranking-move notifier.
 *
 * Called right after an `mrr` write in `saas_entries`. Computes the previous and
 * new rank with cheap `count` queries (same ordering as the public MRR ranking:
 * status = 'published', no incognito, mrr DESC NULLS LAST, id ASC) and,
 * if the startup climbed into the watched Top N, enqueues + sends a `ranking_move`.
 *
 * Never throws: any failure is logged and reported in the result.
 */

export interface RankedStartupInfo {
  id: string
  name: string
  slug: string
  status: string
  isIncognito: boolean
  publishedAt: string | null
  countryFlag?: string
  countrySlug?: string
}

export interface RankingMoveQueries {
  getStartup(startupId: string): Promise<RankedStartupInfo | null>
  /** Number of OTHER ranked startups placed ahead of a startup with this mrr/publishedAt. */
  countAhead(args: { excludeId: string; mrr: number; publishedAt: string | null }): Promise<number>
  /** Name of the OTHER ranked startup placed immediately behind a startup with this mrr/publishedAt. */
  findNextBehind(args: { excludeId: string; mrr: number; publishedAt: string | null }): Promise<string | null>
}

export interface RankingMoveSender {
  sendMessage(args: { chatId: any; text: string; parseMode: 'HTML' }): Promise<{ message_id?: number } | any>
  getDefaultChannelId(): any
}

export interface RankingMoveDeps {
  queries?: RankingMoveQueries
  storage?: StorageProvider
  telegramClient?: RankingMoveSender
}

export interface RankingMoveInput {
  startupId: string
  oldMrr: number | null | undefined
  newMrr: number | null | undefined
}

export interface RankingMoveResult {
  notified: boolean
  previousRank?: number
  newRank?: number
  eventId?: string
  skipReason?: string
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

async function createSupabaseQueries(): Promise<RankingMoveQueries> {
  const { supabase } = await import('~/server/lib/supabase')

  const base = (excludeId: string, select = 'id', head = true) =>
    supabase
      .from('saas_entries')
      .select(select, head ? { count: 'exact', head: true } : undefined)
      .eq('status', 'published')
      .not('is_incognito', 'is', true)
      .not('mrr', 'is', null)
      .neq('id', excludeId)

  return {
    async getStartup(startupId) {
      const { data, error } = await supabase
        .from('saas_entries')
        .select('id, name, slug, status, is_incognito, published_at, countries!saas_countries ( slug, flag )')
        .eq('id', startupId)
        .single()
      if (error) throw error
      if (!data) return null
      const countries = ((data as any).countries as any[]) || []
      return {
        id: data.id,
        name: data.name || 'Startup',
        slug: data.slug,
        status: data.status,
        isIncognito: data.is_incognito === true || (data as any).is_incognito === 'true',
        publishedAt: data.published_at,
        countryFlag: countries[0]?.flag,
        countrySlug: countries[0]?.slug
      }
    },
    async countAhead({ excludeId, mrr, publishedAt }) {
      // Same tie-break as the public ranking: mrr DESC, id ASC
      void publishedAt
      const filter = `mrr.gt.${mrr},and(mrr.eq.${mrr},id.lt.${excludeId})`
      const { count, error } = await base(excludeId).or(filter)
      if (error) throw error
      return count || 0
    },
    async findNextBehind({ excludeId, mrr, publishedAt }) {
      void publishedAt
      const filter = `mrr.lt.${mrr},and(mrr.eq.${mrr},id.gt.${excludeId})`
      const { data, error } = await base(excludeId, 'name, mrr, published_at', false)
        .or(filter)
        .order('mrr', { ascending: false, nullsFirst: false })
        .order('id', { ascending: true })
        .limit(1)
      if (error) throw error
      return ((data as any[]) || [])[0]?.name ?? null
    }
  }
}

export async function notifyRankingMoveReactive(
  input: RankingMoveInput,
  deps: RankingMoveDeps = {}
): Promise<RankingMoveResult> {
  try {
    const newMrr = toNum(input.newMrr)
    const oldMrr = toNum(input.oldMrr)
    if (newMrr === null) return { notified: false, skipReason: 'No new MRR' }
    if (oldMrr !== null && newMrr <= oldMrr) return { notified: false, skipReason: 'MRR did not increase' }

    const queries = deps.queries || await createSupabaseQueries()
    const startup = await queries.getStartup(input.startupId)
    if (!startup) return { notified: false, skipReason: 'Startup not found' }
    if (startup.status !== 'published' || startup.isIncognito) {
      return { notified: false, skipReason: 'Startup not in public ranking' }
    }

    const args = { excludeId: startup.id, publishedAt: startup.publishedAt }
    const newRank = (await queries.countAhead({ ...args, mrr: newMrr })) + 1
    const maxWatch = NOTIFIER_CONFIG.rankingMoveMinRankToWatch
    if (newRank > maxWatch) {
      return { notified: false, newRank, skipReason: `New rank outside Top ${maxWatch}` }
    }

    // 0 = was not ranked before (null mrr)
    const previousRank = oldMrr === null ? 0 : (await queries.countAhead({ ...args, mrr: oldMrr })) + 1
    if (previousRank !== 0 && newRank >= previousRank) {
      return { notified: false, previousRank, newRank, skipReason: 'Rank did not improve' }
    }

    const overtookName = (await queries.findNextBehind({ ...args, mrr: newMrr })) || undefined
    const wasTop10 = previousRank !== 0 && previousRank <= 10
    const wasTop3 = previousRank !== 0 && previousRank <= 3

    const payload: RankingMovePayload = {
      moves: [{
        startupId: startup.id,
        name: startup.name,
        slug: startup.slug,
        countryFlag: startup.countryFlag,
        previousRank,
        newRank,
        overtookName,
        isNewTop10: !wasTop10 && newRank <= 10,
        isNewTop3: !wasTop3 && newRank <= 3,
        isNewCountryInTop: false
      }]
    }

    const storage = deps.storage || new (await import('../db/supabase.storage')).SupabaseStorageProvider()
    const saved = await storage.enqueueEvent({
      eventType: 'ranking_move',
      dedupeKey: `ranking_move:${startup.id}:${newRank}`,
      payload,
      priority: 'high',
      status: 'pending',
      maxAttempts: NOTIFIER_CONFIG.maxRetryAttempts,
      scheduledFor: new Date().toISOString()
    })
    if (!saved) return { notified: false, previousRank, newRank, skipReason: 'Already notified (idempotent)' }

    const rendered = renderRankingMoveMessage(payload)
    if (!rendered.valid || !rendered.text.trim()) {
      await storage.updateEventStatus(saved.id, { status: 'skipped', skipReason: rendered.skipReason || 'Invalid template rendering' })
      return { notified: false, previousRank, newRank, eventId: saved.id, skipReason: rendered.skipReason }
    }

    const client = deps.telegramClient || new (await import('./telegram.client')).TelegramClient()
    let lastMessageId: number | undefined
    for (const chunk of splitMessageIntoChunks(rendered.text, NOTIFIER_CONFIG.maxMessageLength)) {
      const res = await client.sendMessage({ chatId: client.getDefaultChannelId(), text: chunk, parseMode: 'HTML' })
      lastMessageId = res?.message_id ?? lastMessageId
    }
    await storage.updateEventStatus(saved.id, { status: 'sent', telegramMessageId: lastMessageId, processedAt: new Date().toISOString() })

    return { notified: true, previousRank, newRank, eventId: saved.id }
  } catch (err: any) {
    console.error('[Notifier] notifyRankingMoveReactive failed:', err?.message || err)
    return { notified: false, skipReason: err?.message || 'Unknown error' }
  }
}

/** Fire-and-forget helper for API handlers: never blocks, never throws. */
export function triggerRankingMoveCheck(input: RankingMoveInput): void {
  try {
    notifyRankingMoveReactive(input).catch(e => console.error('[Notifier] ranking move check failed:', e))
  } catch (e) {
    console.error('[Notifier] ranking move check failed:', e)
  }
}
