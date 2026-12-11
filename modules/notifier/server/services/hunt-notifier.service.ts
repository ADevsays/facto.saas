import { NOTIFIER_CONFIG } from '../../const/config'
import type { StorageProvider } from '../db/storage.interface'
import type { TelegramClient } from './telegram.client'
import { AntiSpamService } from './anti-spam.service'
import {
  renderHuntLaunchMessage,
  renderHuntLaunchBatchMessage,
  renderHuntVotesMilestoneMessage,
  buildSaasOgImageUrl,
  buildHuntOgImageUrl
} from './formatters/hunt.templates'
import type {
  NotificationEvent,
  HuntLaunchPayload,
  HuntVotesMilestonePayload
} from '../../types'

/** Data needed to announce a Hunt launch. Injectable for tests. */
export interface HuntLaunchLoader {
  loadLaunch(entryId: string): Promise<HuntLaunchPayload | null>
}

export interface HuntVotesLoader {
  loadEntry(entryId: string): Promise<{ name: string; slug: string } | null>
}

/** Un reclamo 'sending' más viejo que esto se considera abandonado (proceso caído a mitad de envío). */
const STALE_CLAIM_MS = 10 * 60_000

export interface HuntNotifyResult {
  success: boolean
  eventId?: string
  messageId?: number
  skipReason?: string
  status?: 'sent' | 'scheduled' | 'held' | 'skipped' | 'duplicate'
  scheduledFor?: string
  threshold?: number
}

/**
 * Highest threshold crossed going from `previous` to `current` (previous < t <= current), or null.
 */
export function selectHuntVotesThreshold(
  previous: number,
  current: number,
  thresholds: readonly number[] = NOTIFIER_CONFIG.huntVotesThresholds
): number | null {
  const crossed = thresholds.filter(t => previous < t && t <= current)
  return crossed.length ? Math.max(...crossed) : null
}

/** Offset (ms) of `timeZone` from UTC at `date`. */
function tzOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(date)
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return asUtc - Math.floor(date.getTime() / 1000) * 1000
}

/** Next end of the quiet window (07:00 local in `timeZone`) after `now`. */
export function nextSilenceEnd(now: Date, timeZone: string = NOTIFIER_CONFIG.defaultTimezone): Date {
  const offset = tzOffsetMs(now, timeZone)
  const local = new Date(now.getTime() + offset) // wall clock expressed as UTC fields
  const endHour = NOTIFIER_CONFIG.silenceHours.end
  const target = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), endHour, 0, 0))
  if (local.getUTCHours() >= endHour) target.setUTCDate(target.getUTCDate() + 1)
  return new Date(target.getTime() - tzOffsetMs(new Date(target.getTime() - offset), timeZone))
}

export interface HuntNotifierOptions {
  storage: StorageProvider
  telegramClient: TelegramClient
  antiSpam?: AntiSpamService
  launchLoader?: HuntLaunchLoader
  votesLoader?: HuntVotesLoader
  now?: () => Date
  /** Best-effort in-process timer to flush scheduled/held events (no cron). Default true. */
  autoFlushTimers?: boolean
}

export class HuntNotifierService {
  private storage: StorageProvider
  private telegramClient: TelegramClient
  private antiSpam: AntiSpamService
  private launchLoader: HuntLaunchLoader
  private votesLoader: HuntVotesLoader
  private now: () => Date
  private autoFlushTimers: boolean

  constructor(options: HuntNotifierOptions) {
    this.storage = options.storage
    this.telegramClient = options.telegramClient
    this.antiSpam = options.antiSpam || new AntiSpamService()
    this.launchLoader = options.launchLoader || new SupabaseHuntLaunchLoader()
    this.votesLoader = options.votesLoader || new SupabaseHuntLaunchLoader()
    this.now = options.now || (() => new Date())
    this.autoFlushTimers = options.autoFlushTimers ?? true
  }

  // ---------------------------------------------------------------- hunt_launch

  async notifyHuntLaunch(entryId: string): Promise<HuntNotifyResult> {
    try {
      // Deliver anything that became due since the last activity (no cron).
      await this.flushDueHuntEvents().catch(e => console.error('[HuntNotifier] flush failed:', e))

      const launch = await this.launchLoader.loadLaunch(entryId)
      if (!launch) return { success: false, status: 'skipped', skipReason: `Hunt entry not publishable: ${entryId}` }

      const now = this.now()
      const silent = this.antiSpam.isSilenceHour(now)
      const windowMs = NOTIFIER_CONFIG.huntLaunchGroupWindowMinutes * 60_000
      const sinceIso = new Date(now.getTime() - windowMs).toISOString()
      const recent = (await this.storage.getRecentEventsByType?.('hunt_launch', sinceIso)) || []
      const recentOthers = recent.filter(e => e.dedupeKey !== `hunt_launch:${entryId}`)
      const hold = recentOthers.length >= NOTIFIER_CONFIG.huntLaunchGroupThreshold

      let scheduledFor = now
      if (hold) {
        const pendingHeld = recentOthers.find(e => e.status === 'pending' && (e.payload as HuntLaunchPayload)?.held)
        scheduledFor = pendingHeld ? new Date(pendingHeld.scheduledFor) : new Date(now.getTime() + windowMs)
      }
      if (silent) {
        const end = nextSilenceEnd(now)
        if (end > scheduledFor) scheduledFor = end
      }

      const payload: HuntLaunchPayload = { ...launch, held: hold }
      const saved = await this.storage.enqueueEvent<HuntLaunchPayload>({
        eventType: 'hunt_launch',
        dedupeKey: `hunt_launch:${entryId}`,
        payload,
        priority: 'high',
        status: 'pending',
        maxAttempts: NOTIFIER_CONFIG.maxRetryAttempts,
        scheduledFor: scheduledFor.toISOString()
      })
      if (!saved) return { success: true, status: 'duplicate', skipReason: 'Already notified (idempotent)' }

      if (silent || hold) {
        this.scheduleFlush(scheduledFor)
        return { success: true, eventId: saved.id, status: silent ? 'scheduled' : 'held', scheduledFor: scheduledFor.toISOString() }
      }

      const [claimed] = await this.claimEvents([saved])
      if (!claimed) return { success: true, eventId: saved.id, status: 'duplicate', skipReason: 'Already being delivered' }
      let messageId: number
      try {
        messageId = await this.sendLaunch(payload)
      } catch (err) {
        await this.releaseEvents([claimed])
        throw err
      }
      await this.storage.updateEventStatus(saved.id, { status: 'sent', telegramMessageId: messageId, processedAt: this.now().toISOString() })
      return { success: true, eventId: saved.id, messageId, status: 'sent' }
    } catch (err: any) {
      console.error('[HuntNotifier] notifyHuntLaunch error:', err)
      return { success: false, skipReason: err?.message }
    }
  }

  /** Hunt OG (/hunt/og/[slug]) -> first capture -> profile OG -> plain text. */
  private async sendLaunch(payload: HuntLaunchPayload): Promise<number> {
    const rendered = renderHuntLaunchMessage(payload)
    if (!rendered.valid) throw new Error(rendered.skipReason || 'Invalid hunt launch template')
    const candidates = [buildHuntOgImageUrl(payload.slug, 0), payload.imageUrl, buildSaasOgImageUrl(payload.slug)].filter(Boolean) as string[]
    return this.sendWithPhotoFallback(candidates, rendered.text)
  }

  private async sendWithPhotoFallback(photoUrls: string[], caption: string): Promise<number> {
    const chatId = this.telegramClient.getDefaultChannelId()
    if (caption.length <= 1024 && typeof (this.telegramClient as any).sendPhoto === 'function') {
      for (const photoUrl of photoUrls) {
        try {
          const res = await (this.telegramClient as any).sendPhoto({ chatId, photoUrl, caption, parseMode: 'HTML' })
          return res.message_id
        } catch (err: any) {
          console.warn(`[HuntNotifier] sendPhoto failed for ${photoUrl}: ${err?.message}`)
        }
      }
    }
    const res = await this.telegramClient.sendMessage({ chatId, text: caption, parseMode: 'HTML', preferLargeMedia: true })
    return res.message_id
  }

  // ------------------------------------------------------- hunt_votes_milestone

  /**
   * Call after `hunt_cast_vote` with the previous and the new upvote count.
   */
  async notifyHuntVotesMilestone(options: {
    entryId: string
    previousVotes: number
    votes: number
    position?: number | null
  }): Promise<HuntNotifyResult> {
    try {
      await this.flushDueHuntEvents().catch(e => console.error('[HuntNotifier] flush failed:', e))

      const threshold = selectHuntVotesThreshold(options.previousVotes, options.votes)
      if (!threshold) return { success: true, status: 'skipped', skipReason: 'No threshold crossed' }

      const entry = await this.votesLoader.loadEntry(options.entryId)
      if (!entry) return { success: false, status: 'skipped', skipReason: `Hunt entry not found: ${options.entryId}`, threshold }

      const now = this.now()
      const silent = this.antiSpam.isSilenceHour(now)
      const scheduledFor = silent ? nextSilenceEnd(now) : now
      const payload: HuntVotesMilestonePayload = {
        entryId: options.entryId,
        name: entry.name,
        slug: entry.slug,
        threshold,
        votes: options.votes,
        position: options.position ?? null
      }
      const saved = await this.storage.enqueueEvent<HuntVotesMilestonePayload>({
        eventType: 'hunt_votes_milestone',
        dedupeKey: `hunt_votes:${options.entryId}:${threshold}`,
        payload,
        priority: 'medium',
        status: 'pending',
        maxAttempts: NOTIFIER_CONFIG.maxRetryAttempts,
        scheduledFor: scheduledFor.toISOString()
      })
      if (!saved) return { success: true, status: 'duplicate', skipReason: 'Already notified (idempotent)', threshold }

      if (silent) {
        this.scheduleFlush(scheduledFor)
        return { success: true, eventId: saved.id, status: 'scheduled', scheduledFor: scheduledFor.toISOString(), threshold }
      }
      const [claimed] = await this.claimEvents([saved])
      if (!claimed) return { success: true, status: 'duplicate', skipReason: 'Already being delivered', threshold }
      try {
        return { ...(await this.dispatchVotesMilestone(claimed)), threshold }
      } catch (err) {
        await this.releaseEvents([claimed])
        throw err
      }
    } catch (err: any) {
      console.error('[HuntNotifier] notifyHuntVotesMilestone error:', err)
      return { success: false, skipReason: err?.message }
    }
  }

  private async dispatchVotesMilestone(event: NotificationEvent<HuntVotesMilestonePayload>): Promise<HuntNotifyResult> {
    const today = this.now().toISOString().substring(0, 10)
    const sentToday = await this.storage.countSentMilestonesToday(today)
    if (sentToday >= NOTIFIER_CONFIG.maxDailyMilestones) {
      const skipReason = `Daily milestone cap reached (${sentToday}/${NOTIFIER_CONFIG.maxDailyMilestones})`
      await this.storage.updateEventStatus(event.id, { status: 'skipped', skipReason })
      return { success: true, eventId: event.id, status: 'skipped', skipReason }
    }
    const rendered = renderHuntVotesMilestoneMessage(event.payload)
    if (!rendered.valid) {
      await this.storage.updateEventStatus(event.id, { status: 'skipped', skipReason: rendered.skipReason })
      return { success: false, eventId: event.id, status: 'skipped', skipReason: rendered.skipReason }
    }
    const messageId = await this.sendWithPhotoFallback(
      [buildHuntOgImageUrl(event.payload.slug, event.payload.votes), buildSaasOgImageUrl(event.payload.slug)],
      rendered.text
    )
    await this.storage.updateEventStatus(event.id, { status: 'sent', telegramMessageId: messageId, processedAt: this.now().toISOString() })
    return { success: true, eventId: event.id, messageId, status: 'sent' }
  }

  // --------------------------------------------------------------------- flush

  /** Reclama (pending -> sending) los eventos; devuelve solo los que esta llamada ha reclamado. */
  private async claimEvents<T>(events: NotificationEvent<T>[]): Promise<NotificationEvent<T>[]> {
    const claimed: NotificationEvent<T>[] = []
    for (const e of events) {
      if (!this.storage.claimEvent || await this.storage.claimEvent(e.id)) claimed.push(e)
    }
    return claimed
  }

  /** Devuelve a pending los eventos reclamados que no llegaron a enviarse. */
  private async releaseEvents(events: NotificationEvent<any>[]) {
    for (const e of events) await this.storage.updateEventStatus(e.id, { status: 'pending' })
  }

  /**
   * Sends Hunt events whose `scheduledFor` is due (quiet hours ended or grouping window closed).
   * Launches are grouped into one message when they were held or when more than the threshold are due.
   */
  async flushDueHuntEvents(): Promise<{ sent: number; skipped: number; failed: number }> {
    const nowIso = this.now().toISOString()
    if (this.antiSpam.isSilenceHour(this.now())) return { sent: 0, skipped: 0, failed: 0 }
    if (this.storage.releaseStaleClaims) {
      const cutoff = new Date(this.now().getTime() - STALE_CLAIM_MS).toISOString()
      await this.storage.releaseStaleClaims(cutoff).catch(e => console.error('[HuntNotifier] stale claim release failed:', e))
    }
    const due = (await this.storage.getPendingEvents(100))
      .filter(e => (e.eventType === 'hunt_launch' || e.eventType === 'hunt_votes_milestone') && e.scheduledFor <= nowIso)
    // Reclamo antes de enviar: dos flushes concurrentes no pueden enviar el mismo evento dos veces.
    const pending = await this.claimEvents(due)
    let sent = 0; let skipped = 0; let failed = 0
    const deliveredLaunchIds = new Set<string>()

    const launches = pending.filter(e => e.eventType === 'hunt_launch') as NotificationEvent<HuntLaunchPayload>[]
    if (launches.length) {
      const group = launches.length > NOTIFIER_CONFIG.huntLaunchGroupThreshold ||
        (launches.length > 1 && launches.some(e => e.payload?.held))
      try {
        if (group) {
          const rendered = renderHuntLaunchBatchMessage({ launches: launches.map(e => e.payload) })
          const res = await this.telegramClient.sendMessage({
            chatId: this.telegramClient.getDefaultChannelId(), text: rendered.text, parseMode: 'HTML', preferLargeMedia: true
          })
          launches.forEach(e => deliveredLaunchIds.add(e.id))
          for (const e of launches) {
            await this.storage.updateEventStatus(e.id, { status: 'sent', telegramMessageId: res.message_id, processedAt: this.now().toISOString() })
          }
          sent += launches.length
        } else {
          for (const e of launches) {
            const messageId = await this.sendLaunch(e.payload)
            deliveredLaunchIds.add(e.id)
            await this.storage.updateEventStatus(e.id, { status: 'sent', telegramMessageId: messageId, processedAt: this.now().toISOString() })
            sent++
          }
        }
      } catch (err: any) {
        failed++
        for (const e of launches) {
          // Solo se revierten los que no llegaron a enviarse; los ya enviados quedan en 'sent'.
          if (deliveredLaunchIds.has(e.id)) continue
          const attempts = (e.attempts || 0) + 1
          await this.storage.updateEventStatus(e.id, { status: attempts >= e.maxAttempts ? 'failed' : 'pending', attempts, lastError: err?.message })
        }
      }
    }

    for (const e of pending.filter(ev => ev.eventType === 'hunt_votes_milestone') as NotificationEvent<HuntVotesMilestonePayload>[]) {
      try {
        const r = await this.dispatchVotesMilestone(e)
        if (r.status === 'sent') sent++; else skipped++
      } catch (err: any) {
        failed++
        const attempts = (e.attempts || 0) + 1
        await this.storage.updateEventStatus(e.id, { status: attempts >= e.maxAttempts ? 'failed' : 'pending', attempts, lastError: err?.message })
      }
    }
    return { sent, skipped, failed }
  }

  private scheduleFlush(at: Date) {
    if (!this.autoFlushTimers) return
    const delay = at.getTime() - Date.now() + 1000
    if (delay <= 0 || delay > 12 * 3600_000) return
    const t = setTimeout(() => { this.flushDueHuntEvents().catch(() => {}) }, delay)
    ;(t as any).unref?.()
  }
}

/** Default loader backed by Supabase (lazy import so tests can inject fakes). */
export class SupabaseHuntLaunchLoader implements HuntLaunchLoader, HuntVotesLoader {
  async loadLaunch(entryId: string): Promise<HuntLaunchPayload | null> {
    const { supabase } = await import('~/server/lib/supabase')
    const { data: entry } = await supabase
      .from('hunt_entries')
      .select('id, saas_id, status, tagline, saas_entries!inner ( name, slug, status, is_incognito, categories!saas_categories ( name ) )')
      .eq('id', entryId)
      .maybeSingle()
    const s: any = Array.isArray((entry as any)?.saas_entries) ? (entry as any).saas_entries[0] : (entry as any)?.saas_entries
    if (!entry || entry.status !== 'published' || !s || s.status !== 'published' || s.is_incognito || !s.slug) return null
    const categories = Array.isArray(s.categories) ? s.categories : s.categories ? [s.categories] : []

    const { data: media } = await supabase
      .from('hunt_media')
      .select('webp_key, sort_order')
      .eq('entry_id', entryId)
      .order('sort_order', { ascending: true })
      .limit(1)
    const key = media?.[0]?.webp_key
    const imageUrl = key ? supabase.storage.from('saas_logos').getPublicUrl(key).data.publicUrl : null

    return {
      entryId,
      saasId: entry.saas_id,
      name: s.name || 'Startup',
      slug: s.slug,
      tagline: entry.tagline || '',
      category: categories[0]?.name || 'Software',
      imageUrl
    }
  }

  async loadEntry(entryId: string): Promise<{ name: string; slug: string } | null> {
    const { supabase } = await import('~/server/lib/supabase')
    const { data } = await supabase
      .from('hunt_entries')
      .select('id, saas_entries!inner ( name, slug, is_incognito )')
      .eq('id', entryId)
      .maybeSingle()
    const s: any = Array.isArray((data as any)?.saas_entries) ? (data as any).saas_entries[0] : (data as any)?.saas_entries
    if (!s?.slug || s.is_incognito) return null
    return { name: s.name || 'Startup', slug: s.slug }
  }
}
