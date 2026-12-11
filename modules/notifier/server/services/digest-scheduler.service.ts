import { DIGEST_SCHEDULER_CONFIG } from '../../const/config'
import { aggregatePopularCategories } from '../../../ranking/utils/popular-categories'
import { addDays, bogotaDate } from '../../../hunt/utils/week'
import { detectCountryRecords } from './detectors/country-records.detector'
import { detectVisitsRecord } from './detectors/visits-records.detector'
import { evaluateOpportunities } from './detectors/opportunities.detector'
import { generateDailyDigest } from './detectors/digest.detector'
import type { StorageProvider } from '../db/storage.interface'
import type { SnapshotService } from './snapshot.service'
import type { VisitsDataSource } from './visits.provider'
import type { HuntDataSource } from './hunt-weekly.source'
import type {
  DigestNoveltySignals,
  HuntWeeklyRecapPayload,
  NotificationEvent,
  SmartDigestPayload,
  SystemSnapshotState
} from '../../types'

type Weights = { [K in keyof typeof DIGEST_SCHEDULER_CONFIG.weights]: number }
type NewEvent<T = any> = Omit<NotificationEvent<T>, 'id' | 'createdAt' | 'updatedAt' | 'attempts'>

export const DIGEST_SNAPSHOT_TYPE = 'digest'
const DAY_MS = 86_400_000

// ---------------------------------------------------------------------------
// Pure functions
// ---------------------------------------------------------------------------

export function emptySignals(): DigestNoveltySignals {
  return { newStartups: 0, huntLaunches: 0, top10Changes: 0, countryRecords: 0, globalRevenueJump: false, visitsRecords: 0, voteMilestones: 0 }
}

/** Pure: accumulated novelty score since the last digest sent. */
export function computeNoveltyScore(signals: DigestNoveltySignals, weights: Weights = DIGEST_SCHEDULER_CONFIG.weights): number {
  return signals.newStartups * weights.newStartup +
    signals.huntLaunches * weights.huntLaunch +
    signals.top10Changes * weights.top10Change +
    signals.countryRecords * weights.countryRecord +
    (signals.globalRevenueJump ? weights.globalRevenueJump : 0) +
    signals.visitsRecords * weights.visitsRecord +
    signals.voteMilestones * weights.voteMilestone
}

export type DigestDecisionReason = 'forced' | 'no_news' | 'min_interval' | 'threshold' | 'max_interval' | 'below_threshold'

export interface DigestDecision {
  send: boolean
  reason: DigestDecisionReason
  score: number
  daysSinceLast: number
}

/**
 * Pure send rule:
 * - score 0 → never (unless forced);
 * - < minDaysBetween (2) days since last digest → wait;
 * - score ≥ threshold (40) → send;
 * - ≥ forceAfterDays (7) days and score > 0 → send.
 */
export function decideDigestSend(input: { score: number; daysSinceLast: number; force?: boolean }): DigestDecision {
  const { score, daysSinceLast, force } = input
  const cfg = DIGEST_SCHEDULER_CONFIG
  const base = { score, daysSinceLast }
  if (force) return { send: true, reason: 'forced', ...base }
  if (score <= 0) return { send: false, reason: 'no_news', ...base }
  if (daysSinceLast < cfg.minDaysBetween) return { send: false, reason: 'min_interval', ...base }
  if (score >= cfg.scoreThreshold) return { send: true, reason: 'threshold', ...base }
  if (daysSinceLast >= cfg.forceAfterDays) return { send: true, reason: 'max_interval', ...base }
  return { send: false, reason: 'below_threshold', ...base }
}

export function daysBetween(fromIso: string | null | undefined, toIso: string): number {
  if (!fromIso) return Number.POSITIVE_INFINITY
  return Math.round((Date.parse(`${toIso}T12:00:00Z`) - Date.parse(`${fromIso.slice(0, 10)}T12:00:00Z`)) / DAY_MS)
}

/** Pure: signals derived by comparing the current state with the last digest snapshot. */
export function diffStateSignals(baseline: SystemSnapshotState | null, current: SystemSnapshotState): Pick<DigestNoveltySignals, 'newStartups' | 'top10Changes' | 'globalRevenueJump'> {
  if (!baseline) return { newStartups: 0, top10Changes: 0, globalRevenueJump: false }
  const prevIds = new Set(baseline.ranking.map(s => s.id))
  const newStartups = current.ranking.filter(s => !prevIds.has(s.id)).length
  const prevTop10 = new Set(baseline.ranking.filter(s => s.rank !== undefined && s.rank <= 10).map(s => s.id))
  const top10Changes = current.ranking.filter(s => s.rank !== undefined && s.rank <= 10 && !prevTop10.has(s.id)).length
  const prevRev = baseline.global.totalRevenue || 0
  const globalRevenueJump = prevRev > 0 && (current.global.totalRevenue - prevRev) / prevRev >= DIGEST_SCHEDULER_CONFIG.globalRevenueJumpRatio
  return { newStartups, top10Changes, globalRevenueJump }
}

/** Pure: counts record/milestone events (outbox + freshly detected), deduped by dedupeKey. */
export function countEventSignals(events: Array<Pick<NotificationEvent, 'eventType' | 'dedupeKey'>>): Pick<DigestNoveltySignals, 'countryRecords' | 'visitsRecords' | 'voteMilestones'> {
  const seen = new Set<string>()
  const out = { countryRecords: 0, visitsRecords: 0, voteMilestones: 0 }
  const voteTypes = DIGEST_SCHEDULER_CONFIG.voteMilestoneEventTypes as readonly string[]
  for (const e of events) {
    if (seen.has(e.dedupeKey)) continue
    seen.add(e.dedupeKey)
    if (e.eventType === 'country_record') out.countryRecords++
    else if (e.eventType === 'visits_record') out.visitsRecords++
    else if (voteTypes.includes(e.eventType)) out.voteMilestones++
  }
  return out
}

export function smartDigestKey(fromDate: string, toDate: string): string {
  return `digest:${fromDate}:${toDate}`
}

// ---------------------------------------------------------------------------
// Runner (I/O)
// ---------------------------------------------------------------------------

export interface DigestEvaluation {
  dateStr: string
  fromDate: string
  lastDigestDate: string | null
  signals: DigestNoveltySignals
  decision: DigestDecision
  current: SystemSnapshotState
  baseline: SystemSnapshotState | null
  recordEvents: NewEvent[]
}

export interface SmartDigestDeps {
  storage: StorageProvider
  snapshotService: SnapshotService
  visitsProvider: VisitsDataSource
  huntSource?: HuntDataSource
}

export class DigestScheduler {
  constructor(private deps: SmartDigestDeps) {}

  /** Reads state, runs the daily record detectors and scores novelty. Writes nothing. */
  async evaluate(dateStr = bogotaDate(), force = false): Promise<DigestEvaluation> {
    const { storage, snapshotService, huntSource } = this.deps
    const digestDoc = await storage.getLatestSnapshot(DIGEST_SNAPSHOT_TYPE)
    const dailyDoc = await storage.getLatestSnapshot('milestone')
    const baseline = digestDoc?.state ?? dailyDoc?.state ?? null
    const lastDigestDate = digestDoc?.state.date ?? null
    const current = await snapshotService.captureCurrentState(dateStr)

    // Daily record detectors (moved here from the 15-min milestone cycle): compare with yesterday's snapshot.
    const recordEvents: NewEvent[] = []
    if (dailyDoc) {
      const aggregates = Object.entries(current.countries).map(([slug, c]) => ({
        slug, name: c.name || slug, flag: c.flag || '', totalRevenue: c.totalRevenue, startupsCount: c.startupsCount
      }))
      recordEvents.push(...detectCountryRecords(aggregates, dailyDoc.state))
      recordEvents.push(...detectVisitsRecord(current.visits.today, current.date, dailyDoc.state))
    }

    const fromDate = lastDigestDate ?? baseline?.date ?? addDays(dateStr, -7)
    const sinceIso = digestDoc?.createdAt ?? dailyDoc?.createdAt ?? `${fromDate}T00:00:00Z`
    const outboxEvents = storage.getEventsSince ? await storage.getEventsSince(sinceIso) : []

    let huntLaunches = 0
    if (huntSource) {
      try { huntLaunches = await huntSource.countLaunches(fromDate, dateStr) } catch { huntLaunches = 0 }
    }

    const signals: DigestNoveltySignals = {
      ...emptySignals(),
      ...diffStateSignals(baseline, current),
      ...countEventSignals([...outboxEvents, ...recordEvents]),
      huntLaunches
    }
    const decision = decideDigestSend({ score: computeNoveltyScore(signals), daysSinceLast: daysBetween(lastDigestDate, dateStr), force })
    return { dateStr, fromDate, lastDigestDate, signals, decision, current, baseline, recordEvents }
  }

  /** Builds the digest event for an evaluation (optionally merged with the Monday Hunt recap). */
  buildDigestEvent(ev: DigestEvaluation, huntRecap?: HuntWeeklyRecapPayload | null): { event: NewEvent<SmartDigestPayload>; state: SystemSnapshotState } {
    const { current, baseline, dateStr, fromDate } = ev
    const opp = evaluateOpportunities(current.ranking, baseline, dateStr)
    const selectedOpps = opp.eligibleOpportunities.slice(0, 5)
    const state: SystemSnapshotState = JSON.parse(JSON.stringify(current))
    for (const o of selectedOpps) {
      state.sentOpportunities[o.startupId] = { lastSentDate: dateStr, lastScore: o.score, lastMrr: o.currentMrr }
    }

    const base = generateDailyDigest({
      currentRanking: current.ranking,
      currentCountries: current.countries,
      currentGlobalRevenue: current.global.totalRevenue,
      previousSnapshot: baseline,
      todayVisits: current.visits.today,
      sevenDayAvgVisits: this.deps.visitsProvider.getSevenDayAverage(current.visits.history),
      opportunities: selectedOpps,
      dateStr
    })

    const popularCategories = aggregatePopularCategories(
      current.ranking.filter(s => !s.isIncognito).map(s => ({ views: s.views, categories: { name: s.category, slug: s.category.toLowerCase() } })),
      DIGEST_SCHEDULER_CONFIG.popularCategoriesLimit
    ).filter(c => c.views > 0).map(({ name, views, startups }) => ({ name, views, startups }))

    const payload: SmartDigestPayload = {
      ...base.payload,
      isQuietDay: base.payload.isQuietDay && ev.decision.score <= 0 && !huntRecap,
      periodDays: Math.max(1, daysBetween(fromDate, dateStr)),
      fromDate,
      toDate: dateStr,
      noveltyScore: ev.decision.score,
      popularCategories,
      huntRecap: huntRecap ?? null
    }
    return { event: { ...base, dedupeKey: smartDigestKey(fromDate, dateStr), payload }, state }
  }

  /** Persists the digest: enqueue (idempotent by key) and, if new, store the digest snapshot. */
  async commitDigest(ev: DigestEvaluation, huntRecap?: HuntWeeklyRecapPayload | null): Promise<{ enqueued: boolean; dedupeKey: string }> {
    const { event, state } = this.buildDigestEvent(ev, huntRecap)
    const saved = await this.deps.storage.enqueueEvent(event)
    if (saved) await this.deps.storage.saveSnapshot(state, DIGEST_SNAPSHOT_TYPE)
    return { enqueued: Boolean(saved), dedupeKey: event.dedupeKey }
  }
}
