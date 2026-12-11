import { NOTIFIER_CONFIG } from '../../../const/config'
import { addDays, isoWeekNumber, isoWeekYear, mondayOf } from '../../../../hunt/utils/week'
import type { HuntWeeklyRecapEntry, HuntWeeklyRecapPayload, NotificationEvent } from '../../../types'

/** Raw Hunt entry for the recap, already sorted like `/api/hunt/list` (vote_score desc, upvotes desc, ...). */
export interface HuntWeeklySourceEntry {
  name: string
  slug: string
  voteScore: number
  upvotes: number
  downvotes: number
  comments: number
}

/** Monday (YYYY-MM-DD) of the Monday–Sunday week that closed most recently before `todayIso` (Bogotá date). */
export function previousClosedWeekStart(todayIso: string): string {
  return addDays(mondayOf(todayIso), -7)
}

export function huntWeekKey(weekStart: string): string {
  return `hunt_week:${isoWeekYear(weekStart)}-W${String(isoWeekNumber(weekStart)).padStart(2, '0')}`
}

/** Pure: builds the recap payload, or null when the week had no launches. */
export function buildHuntWeeklyRecap(weekStart: string, entries: HuntWeeklySourceEntry[]): HuntWeeklyRecapPayload | null {
  if (!entries.length) return null
  const ranked: HuntWeeklyRecapEntry[] = entries.map((e, i) => ({
    rank: i + 1,
    name: e.name,
    slug: e.slug,
    voteScore: e.voteScore,
    upvotes: e.upvotes,
    comments: e.comments
  }))
  return {
    weekStart,
    weekEnd: addDays(weekStart, 6),
    isoYear: isoWeekYear(weekStart),
    isoWeek: isoWeekNumber(weekStart),
    launchesCount: entries.length,
    totalVotes: entries.reduce((sum, e) => sum + (e.upvotes || 0) + (e.downvotes || 0), 0),
    totalComments: entries.reduce((sum, e) => sum + (e.comments || 0), 0),
    podium: ranked.slice(0, 3),
    top10: ranked.slice(0, 10),
    weekUrlPath: `/hunt/week?start=${weekStart}`
  }
}

/** Pure: builds the `hunt_weekly_recap` outbox event (null for an empty week). */
export function detectHuntWeeklyRecap(
  weekStart: string,
  entries: HuntWeeklySourceEntry[]
): Omit<NotificationEvent<HuntWeeklyRecapPayload>, 'id' | 'createdAt' | 'updatedAt' | 'attempts'> | null {
  const payload = buildHuntWeeklyRecap(weekStart, entries)
  if (!payload) return null
  return {
    eventType: 'hunt_weekly_recap',
    dedupeKey: huntWeekKey(weekStart),
    payload,
    priority: 'high',
    status: 'pending',
    maxAttempts: NOTIFIER_CONFIG.maxRetryAttempts,
    scheduledFor: new Date().toISOString()
  }
}
