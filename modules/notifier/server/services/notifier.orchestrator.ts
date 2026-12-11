import type { StorageProvider } from '../db/storage.interface'
import { SupabaseStorageProvider } from '../db/supabase.storage'
import { TelegramClient } from './telegram.client'
import { PlatformVisitsProvider, type VisitsDataSource } from './visits.provider'
import { SnapshotService } from './snapshot.service'
import { OutboxService } from './outbox.service'
import { AntiSpamService } from './anti-spam.service'
import { DigestScheduler } from './digest-scheduler.service'
import { SupabaseHuntDataSource, type HuntDataSource } from './hunt-weekly.source'
import { detectHuntWeeklyRecap, huntWeekKey, previousClosedWeekStart } from './detectors/hunt-weekly.detector'
import { renderSmartDigestMessage, renderHuntWeeklyRecapMessage } from './formatters/message.templates'
import { bogotaDate, isMonday, addDays as addDaysIso } from '../../../hunt/utils/week'
import { detectNewStartups } from './detectors/new-startups.detector'
import { detectCountryRecords } from './detectors/country-records.detector'
import { detectRankingMoves } from './detectors/ranking-moves.detector'
import { detectVisitsRecord } from './detectors/visits-records.detector'
import { evaluateOpportunities } from './detectors/opportunities.detector'
import { generateDailyDigest } from './detectors/digest.detector'
import { supabase } from '~/server/lib/supabase'
import { NOTIFIER_CONFIG } from '../../const/config'
import type { AdSlotTakenPayload, NotificationEvent as AdNotificationEvent } from '../../types'
import { renderNewStartupMessage, renderVisitsMilestoneMessage } from './formatters/message.templates'
import { renderAdSlotTakenMessage } from './formatters/message.templates'
import { getAdSlotNextPrice } from '../../../ads/const/slots'
import { HuntNotifierService } from './hunt-notifier.service'
import { splitMessageIntoChunks } from './formatters/html.formatter'
import { formatMilestone } from '~/modules/achievements/server/const/thresholds'
import type { SystemSnapshotState, NewStartupPayload, VisitsMilestonePayload } from '../../types'

export interface OrchestratorOptions {
  storage?: StorageProvider
  telegramClient?: TelegramClient
  visitsProvider?: VisitsDataSource
  huntSource?: HuntDataSource
  antiSpam?: AntiSpamService
  dryRun?: boolean
}

export class NotifierOrchestrator {
  public storage: StorageProvider
  public telegramClient: TelegramClient
  public visitsProvider: VisitsDataSource
  public snapshotService: SnapshotService
  public outboxService: OutboxService
  public antiSpam: AntiSpamService
  public huntSource!: HuntDataSource

  constructor(options: OrchestratorOptions = {}) {
    this.storage = options.storage || new SupabaseStorageProvider()
    this.telegramClient = options.telegramClient || new TelegramClient({ dryRun: options.dryRun })
    if (options.dryRun !== undefined) {
      this.telegramClient.setDryRun(options.dryRun)
    }
    this.visitsProvider = options.visitsProvider || new PlatformVisitsProvider()
    this.antiSpam = options.antiSpam || new AntiSpamService({ ignoreSilenceHours: options.dryRun })
    this.snapshotService = new SnapshotService(this.storage, this.visitsProvider)
    this.outboxService = new OutboxService(this.storage, this.telegramClient, this.antiSpam)
    this.huntSource = options.huntSource || new SupabaseHuntDataSource()
  }

  /**
   * Initializes baseline snapshot without generating or sending any historical events.
   */
  async initializeBaseline(): Promise<{ state: SystemSnapshotState; message: string }> {
    const currentState = await this.snapshotService.captureCurrentState()
    await this.snapshotService.saveSnapshot(currentState, 'milestone')
    return {
      state: currentState,
      message: 'Baseline snapshot initialized successfully. No events enqueued.'
    }
  }

  /**
   * Runs the regular milestone detection and dispatch cycle (every 5-15 mins).
   */
  async runMilestoneCycle(): Promise<{
    isBaseline: boolean
    enqueuedCount: number
    dispatchResult: { processed: number; sent: number; skipped: number; failed: number }
  }> {
    const previousSnapshot = await this.snapshotService.getLatestSnapshot('milestone')

    if (!previousSnapshot) {
      // First run: save baseline and exit safely without spamming
      console.log('[NotifierOrchestrator] No previous snapshot found. Initializing baseline.')
      await this.initializeBaseline()
      return {
        isBaseline: true,
        enqueuedCount: 0,
        dispatchResult: { processed: 0, sent: 0, skipped: 0, failed: 0 }
      }
    }

    const currentState = await this.snapshotService.captureCurrentState()
    let enqueuedCount = 0

    // 1. Detect New Startups
    const newStartupEvents = detectNewStartups(currentState.ranking, previousSnapshot)
    for (const evt of newStartupEvents) {
      const saved = await this.storage.enqueueEvent(evt)
      if (saved) enqueuedCount++
    }

    // 2. Detect Country Records
    const countryAggregates = Object.entries(currentState.countries).map(([slug, c]) => ({
      slug,
      name: c.name || slug,
      flag: c.flag || '',
      totalRevenue: c.totalRevenue,
      startupsCount: c.startupsCount
    }))
    const countryRecordEvents = detectCountryRecords(countryAggregates, previousSnapshot)
    for (const evt of countryRecordEvents) {
      const saved = await this.storage.enqueueEvent(evt)
      if (saved) enqueuedCount++
    }

    // 3. Detect Ranking Moves
    const rankingMoveEvents = detectRankingMoves(currentState.ranking, previousSnapshot)
    for (const evt of rankingMoveEvents) {
      const saved = await this.storage.enqueueEvent(evt)
      if (saved) enqueuedCount++
    }

    // 4. Detect Visits Records
    const visitsEvents = detectVisitsRecord(currentState.visits.today, currentState.date, previousSnapshot)
    for (const evt of visitsEvents) {
      const saved = await this.storage.enqueueEvent(evt)
      if (saved) enqueuedCount++
    }

    // 5. Evaluate Opportunities for Standalone Alert (if exceptional)
    const oppResult = evaluateOpportunities(currentState.ranking, previousSnapshot, currentState.date)
    for (const evt of oppResult.standaloneAlertEvents) {
      const saved = await this.storage.enqueueEvent(evt)
      if (saved) enqueuedCount++
    }

    // Save updated snapshot state
    await this.snapshotService.saveSnapshot(currentState, 'milestone')

    // Process outbox queue
    const dispatchResult = await this.outboxService.processOutbox()

    return {
      isBaseline: false,
      enqueuedCount,
      dispatchResult
    }
  }

  /**
   * Runs the Daily Digest generation and dispatch cycle.
   */
  async runDailyDigestCycle(
    dateStr = new Date().toISOString().substring(0, 10),
    force = false
  ): Promise<{
    digestEnqueued: boolean
    dispatchResult: { processed: number; sent: number; skipped: number; failed: number }
  }> {
    const previousSnapshot = await this.snapshotService.getLatestSnapshot('milestone')
    const currentState = await this.snapshotService.captureCurrentState(dateStr)

    // Calculate visits 7-day average
    const sevenDayAvg = this.visitsProvider.getSevenDayAverage(currentState.visits.history)

    // Evaluate opportunities for inclusion in digest
    const oppResult = evaluateOpportunities(currentState.ranking, previousSnapshot, dateStr)
    const selectedOpps = oppResult.eligibleOpportunities.slice(0, 5)

    // Update sent opportunities cooldown registry in current state
    const sentOpps = { ...(currentState.sentOpportunities || {}) }
    for (const opp of selectedOpps) {
      sentOpps[opp.startupId] = {
        lastSentDate: dateStr,
        lastScore: opp.score,
        lastMrr: opp.currentMrr
      }
    }
    currentState.sentOpportunities = sentOpps

    // Generate daily digest
    const digestEvent = generateDailyDigest({
      currentRanking: currentState.ranking,
      currentCountries: currentState.countries,
      currentGlobalRevenue: currentState.global.totalRevenue,
      previousSnapshot,
      todayVisits: currentState.visits.today,
      sevenDayAvgVisits: sevenDayAvg,
      opportunities: selectedOpps,
      dateStr
    })

    if (force) {
      digestEvent.dedupeKey = `digest:${dateStr}:${Date.now()}`
    }

    const saved = await this.storage.enqueueEvent(digestEvent)
    await this.snapshotService.saveSnapshot(currentState, 'milestone')

    // Process outbox immediately
    const dispatchResult = await this.outboxService.processOutbox()

    return {
      digestEnqueued: Boolean(saved),
      dispatchResult
    }
  }

  /**
   * Sends a test diagnostic message directly to admin chat.
   */
  async sendTestMessage(adminChatId?: string | number): Promise<{ success: boolean; messageId?: number }> {
    const targetChat = adminChatId || this.telegramClient.getDefaultChannelId() || process.env.TELEGRAM_ADMIN_CHAT_ID
    if (!targetChat) {
      throw new Error('Neither TELEGRAM_ADMIN_CHAT_ID nor target channel is configured')
    }

    const dateStr = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' })
    const text = `🧪 <b>Prueba de conexión Facto Notifier</b>\n\nEl bot de Telegram está correctamente configurado.\nFecha: <code>${dateStr}</code>\nModo Dry-Run: <b>${this.telegramClient.isDryRun() ? 'ACTIVADO (Simulación)' : 'DESACTIVADO (Envíos Reales)'}</b>`

    const res = await this.telegramClient.sendMessage({
      chatId: targetChat,
      text,
      parseMode: 'HTML'
    })

    return {
      success: true,
      messageId: res.message_id
    }
  }

  /**
   * Fetches published startup details required for reactive notifications.
   */
  private async fetchStartupForNotification(startupId: string): Promise<{
    startup?: {
      id: string
      name: string
      slug: string
      category: string
      country?: string
      countryFlag?: string
      mrr: number | null
      currency: string
      isIncognito: boolean
      description?: string | null
    }
    error?: string
  }> {
    const { data: startup, error: startupError } = await supabase
      .from('saas_entries')
      .select(`
        id, name, slug, status, mrr, currency, is_incognito, startup_type, published_at,
        categories!saas_categories ( name, slug ),
        countries!saas_countries ( name, slug, flag )
      `)
      .eq('id', startupId)
      .single()

    if (startupError || !startup) {
      return { error: `Startup not found: ${startupError?.message || startupId}` }
    }

    if (startup.status !== 'published') {
      return { error: `Startup is in '${startup.status}' status, not published` }
    }

    const categories = (startup.categories as any[]) || []
    const category = categories[0]?.name || 'Software'
    const countries = (startup.countries as any[]) || []
    const country = countries[0]?.name
    const countryFlag = countries[0]?.flag

    return {
      startup: {
        id: startup.id,
        name: startup.name || 'Startup',
        slug: startup.slug || startup.id,
        category,
        country,
        countryFlag,
        mrr: startup.mrr !== null ? Number(startup.mrr) : null,
        currency: startup.currency || 'USD',
        isIncognito: Boolean(startup.is_incognito),
        description: startup.startup_type || null
      }
    }
  }

  /**
   * Reactively notifies Telegram channel when a new startup is published,
   * calculating its exact ranking position.
   */
  async notifyNewStartupReactive(startupId: string): Promise<{
    success: boolean
    eventId?: string
    messageId?: number
    skipReason?: string
    rank?: number
  }> {
    try {
      const fetched = await this.fetchStartupForNotification(startupId)
      if (!fetched.startup) {
        return { success: false, skipReason: fetched.error }
      }
      const s = fetched.startup

      // Posición exacta en el ranking público: solo startups publicadas y no incógnito (spec).
      // Para incógnito no hay posición, así que no aparece en el mensaje.
      const { data: allRanked } = await supabase
        .from('saas_entries')
        .select('id, mrr, published_at, is_incognito')
        .eq('status', 'published')
        .not('is_incognito', 'is', true)
        .order('mrr', { ascending: false, nullsFirst: false })
        .order('published_at', { ascending: true })
        .order('id', { ascending: true })

      const rankIndex = (allRanked || []).findIndex(item => item.id === startupId)
      const rank = !s.isIncognito && rankIndex >= 0 ? rankIndex + 1 : undefined
      const totalRanked = allRanked?.length || 0

      const payload: NewStartupPayload = {
        startups: [{
          ...s,
          rank,
          totalRanked
        }]
      }

      const dedupeKey = `new_startup:${s.id}`
      const savedEvent = await this.storage.enqueueEvent({
        eventType: 'new_startup',
        dedupeKey,
        payload,
        priority: 'high',
        status: 'pending',
        maxAttempts: NOTIFIER_CONFIG.maxRetryAttempts,
        scheduledFor: new Date().toISOString()
      })

      if (!savedEvent) {
        return { success: true, skipReason: 'Already notified (idempotent)', rank }
      }

      const rendered = renderNewStartupMessage(payload)
      if (!rendered.valid || !rendered.text.trim()) {
        await this.storage.updateEventStatus(savedEvent.id, {
          status: 'skipped',
          skipReason: rendered.skipReason || 'Invalid template rendering'
        })
        return { success: false, eventId: savedEvent.id, skipReason: rendered.skipReason, rank }
      }

      const chunks = splitMessageIntoChunks(rendered.text, NOTIFIER_CONFIG.maxMessageLength)
      let lastMessageId: number | null = null

      for (const chunk of chunks) {
        const res = await this.telegramClient.sendMessage({
          chatId: this.telegramClient.getDefaultChannelId(),
          text: chunk,
          parseMode: 'HTML',
          preferLargeMedia: true
        })
        lastMessageId = res.message_id
      }

      await this.storage.updateEventStatus(savedEvent.id, {
        status: 'sent',
        telegramMessageId: lastMessageId || undefined,
        processedAt: new Date().toISOString()
      })

      return {
        success: true,
        eventId: savedEvent.id,
        messageId: lastMessageId || undefined,
        rank
      }
    } catch (err: any) {
      console.error('[Notifier] Error in notifyNewStartupReactive:', err)
      return { success: false, skipReason: err.message }
    }
  }

  /**
   * Reactively notifies Telegram channel when a startup achieves a visits milestone.
   */
  async notifyVisitsMilestoneReactive(options: {
    startupId: string
    milestone: number
  }): Promise<{
    success: boolean
    eventId?: string
    messageId?: number
    skipReason?: string
  }> {
    try {
      const { startupId, milestone } = options
      const fetched = await this.fetchStartupForNotification(startupId)
      if (!fetched.startup) {
        return { success: false, skipReason: fetched.error }
      }
      const s = fetched.startup

      const payload: VisitsMilestonePayload = {
        startupId: s.id,
        name: s.name,
        slug: s.slug,
        category: s.category,
        country: s.country,
        countryFlag: s.countryFlag,
        mrr: s.mrr,
        currency: s.currency,
        isIncognito: s.isIncognito,
        milestone,
        formattedMilestone: formatMilestone(milestone)
      }

      const dedupeKey = `visits_milestone:${s.id}:${milestone}`
      const savedEvent = await this.storage.enqueueEvent({
        eventType: 'visits_milestone',
        dedupeKey,
        payload,
        priority: 'high',
        status: 'pending',
        maxAttempts: NOTIFIER_CONFIG.maxRetryAttempts,
        scheduledFor: new Date().toISOString()
      })

      if (!savedEvent) {
        return { success: true, skipReason: 'Already notified (idempotent)' }
      }

      const rendered = renderVisitsMilestoneMessage(payload)
      if (!rendered.valid || !rendered.text.trim()) {
        await this.storage.updateEventStatus(savedEvent.id, {
          status: 'skipped',
          skipReason: rendered.skipReason || 'Invalid template rendering'
        })
        return { success: false, eventId: savedEvent.id, skipReason: rendered.skipReason }
      }

      const chunks = splitMessageIntoChunks(rendered.text, NOTIFIER_CONFIG.maxMessageLength)
      let lastMessageId: number | null = null

      for (const chunk of chunks) {
        const res = await this.telegramClient.sendMessage({
          chatId: this.telegramClient.getDefaultChannelId(),
          text: chunk,
          parseMode: 'HTML',
          preferLargeMedia: true
        })
        lastMessageId = res.message_id
      }

      await this.storage.updateEventStatus(savedEvent.id, {
        status: 'sent',
        telegramMessageId: lastMessageId || undefined,
        processedAt: new Date().toISOString()
      })

      return {
        success: true,
        eventId: savedEvent.id,
        messageId: lastMessageId || undefined
      }
    } catch (err: any) {
      console.error('[Notifier] Error in notifyVisitsMilestoneReactive:', err)
      return { success: false, skipReason: err.message }
    }
  }

  /**
   * Returns the first full hour (in the notifier timezone) after `from` that is outside
   * the silence window, i.e. 07:00 local when called during quiet hours.
   */
  getNextSilenceEnd(from: Date): Date {
    const d = new Date(from.getTime())
    d.setUTCMinutes(0, 0, 0)
    for (let i = 0; i < 48; i++) {
      d.setUTCHours(d.getUTCHours() + 1)
      if (!this.antiSpam.isSilenceHour(d)) return new Date(d.getTime())
    }
    return d
  }

  /**
   * Reactively notifies the Telegram channel when a paid purchase takes or outbids an ad slot
   * (FOMO to sell ads). Only called from `/api/ads/setup` (real Whop purchases), never from
   * admin affiliate assignments. Never includes the buyer email.
   *
   * Anti-spam decision (see NOTIFIER_CONFIG.adSlot):
   * - Quiet hours: the event is enqueued with scheduledFor = next 07:00 and sent by the outbox.
   * - Cooldown: if another individual ad message was sent/scheduled less than `cooldownMinutes`
   *   ago, this one is scheduled right after the cooldown (outbox delivers it).
   * - Grouping: when `maxSinglePerHour` (3) individual events already exist in the last hour,
   *   this event is stored as skipped (`grouped_into_hourly_summary`) and a single summary event
   *   (`ad_slot:summary:<hour>`) is scheduled for the end of the window. Later purchases in that
   *   hour only get skipped; the summary count is therefore "at least N".
   */
  async notifyAdSlotTakenReactive(input: {
    adId: string
    position: number
    price: number
    /** Price to take the slot back, computed with the ads auction rule. */
    nextPrice?: number
    wasOutbid?: boolean
    adName?: string | null
    /** Whether the ad name is already visible in the public band. */
    isPublic?: boolean
    now?: Date
  }): Promise<{
    success: boolean
    mode?: 'sent' | 'scheduled' | 'grouped' | 'duplicate'
    eventId?: string
    summaryEventId?: string
    messageId?: number
    scheduledFor?: string
    skipReason?: string
  }> {
    try {
      const cfg = NOTIFIER_CONFIG.adSlot
      const position = Math.floor(Number(input?.position))
      const price = Number(input?.price)
      if (!input?.adId || !Number.isFinite(position) || position < 1 || !Number.isFinite(price) || price <= 0) {
        return { success: false, skipReason: 'Invalid ad slot input' }
      }
      const now = input.now || new Date()
      const nowMs = now.getTime()

      const payload: AdSlotTakenPayload = {
        kind: 'single',
        adId: input.adId,
        position,
        price,
        nextPrice: Number.isFinite(Number(input.nextPrice)) && Number(input.nextPrice) > price ? Number(input.nextPrice) : getAdSlotNextPrice(position, price),
        wasOutbid: Boolean(input.wasOutbid),
        adName: input.isPublic !== false && input.adName && input.adName.trim() ? input.adName.trim() : null
      }

      const windowStartIso = new Date(nowMs - cfg.groupWindowMinutes * 60_000).toISOString()
      const recent: AdNotificationEvent[] = this.storage.getRecentEventsByType
        ? await this.storage.getRecentEventsByType('ad_slot_taken', windowStartIso)
        : []
      const recentSingles = recent.filter(e => (e.payload as AdSlotTakenPayload)?.kind !== 'summary' && e.dedupeKey !== `ad_slot:${input.adId}`)
      const activeSingles = recentSingles.filter(e => e.skipReason !== 'grouped_into_hourly_summary' && e.status !== 'skipped')

      const adjustForSilence = (d: Date) => (this.antiSpam.isSilenceHour(d) ? this.getNextSilenceEnd(d) : d)
      const baseEvent = {
        eventType: 'ad_slot_taken' as const,
        dedupeKey: `ad_slot:${input.adId}`,
        payload,
        priority: 'high' as const,
        maxAttempts: NOTIFIER_CONFIG.maxRetryAttempts
      }

      // 1. Grouping: too many in the last hour
      if (activeSingles.length >= cfg.maxSinglePerHour) {
        const saved = await this.storage.enqueueEvent({ ...baseEvent, status: 'skipped', scheduledFor: now.toISOString() })
        if (!saved) return { success: true, mode: 'duplicate', skipReason: 'Already notified (idempotent)' }
        await this.storage.updateEventStatus(saved.id, { status: 'skipped', skipReason: 'grouped_into_hourly_summary' })

        const bucket = now.toISOString().substring(0, 13)
        const summaryAt = adjustForSilence(new Date(nowMs + cfg.groupWindowMinutes * 60_000))
        const positions = [...recentSingles.map(e => Number((e.payload as AdSlotTakenPayload)?.position)), position]
          .filter(p => Number.isFinite(p))
        const summary = await this.storage.enqueueEvent<AdSlotTakenPayload>({
          eventType: 'ad_slot_taken',
          dedupeKey: `ad_slot:summary:${bucket}`,
          payload: { kind: 'summary', count: recentSingles.length + 1, positions, windowStart: windowStartIso },
          priority: 'high',
          status: 'pending',
          maxAttempts: NOTIFIER_CONFIG.maxRetryAttempts,
          scheduledFor: summaryAt.toISOString()
        })
        return {
          success: true,
          mode: 'grouped',
          eventId: saved.id,
          summaryEventId: summary?.id,
          scheduledFor: summary ? summaryAt.toISOString() : undefined,
          skipReason: 'grouped_into_hourly_summary'
        }
      }

      // 2. Quiet hours / cooldown -> schedule for the outbox
      let sendAt = now
      const lastSlotMs = activeSingles.reduce((max, e) => {
        const t = e.status === 'sent' && e.processedAt
          ? new Date(e.processedAt).getTime()
          : e.status === 'pending' ? new Date(e.scheduledFor).getTime() : 0
        return Number.isFinite(t) && t > max ? t : max
      }, 0)
      const cooldownEnd = lastSlotMs + cfg.cooldownMinutes * 60_000
      if (lastSlotMs && cooldownEnd > nowMs) sendAt = new Date(cooldownEnd)
      sendAt = adjustForSilence(sendAt)

      const saved = await this.storage.enqueueEvent({ ...baseEvent, status: 'pending', scheduledFor: sendAt.toISOString() })
      if (!saved) return { success: true, mode: 'duplicate', skipReason: 'Already notified (idempotent)' }

      if (sendAt.getTime() > nowMs) {
        return { success: true, mode: 'scheduled', eventId: saved.id, scheduledFor: sendAt.toISOString() }
      }

      // 3. Send now
      const rendered = renderAdSlotTakenMessage(payload)
      if (!rendered.valid || !rendered.text.trim()) {
        await this.storage.updateEventStatus(saved.id, {
          status: 'skipped',
          skipReason: rendered.skipReason || 'Invalid template rendering'
        })
        return { success: false, eventId: saved.id, skipReason: rendered.skipReason }
      }

      let lastMessageId: number | null = null
      for (const chunk of splitMessageIntoChunks(rendered.text, NOTIFIER_CONFIG.maxMessageLength)) {
        const res = await this.telegramClient.sendMessage({
          chatId: this.telegramClient.getDefaultChannelId(),
          text: chunk,
          parseMode: 'HTML',
          disableWebPagePreview: true
        })
        lastMessageId = res.message_id
      }

      await this.storage.updateEventStatus(saved.id, {
        status: 'sent',
        telegramMessageId: lastMessageId || undefined,
        processedAt: new Date().toISOString()
      })
      return { success: true, mode: 'sent', eventId: saved.id, messageId: lastMessageId || undefined }
    } catch (err: any) {
      // On send failure the event stays pending and the outbox retries it.
      console.error('[Notifier] Error in notifyAdSlotTakenReactive:', err)
      return { success: false, skipReason: err?.message }
    }
  }

  // -------------------------------------------------------------------------
  // Smart digest (daily evaluation) + Facto Hunt weekly recap
  // -------------------------------------------------------------------------

  private digestScheduler(): DigestScheduler {
    return new DigestScheduler({
      storage: this.storage,
      snapshotService: this.snapshotService,
      visitsProvider: this.visitsProvider,
      huntSource: this.huntSource
    })
  }

  private async enqueueAll(events: Array<Parameters<StorageProvider['enqueueEvent']>[0]>): Promise<number> {
    let count = 0
    for (const evt of events) {
      if (await this.storage.enqueueEvent(evt)) count++
    }
    return count
  }

  /**
   * Daily cron: evaluates the novelty score since the last digest sent and only sends when the
   * scheduler rules allow it. Also runs the daily country/visits record detectors.
   * `dryRun` previews without writing anything; `force` skips the rules.
   */
  async runSmartDigestCycle(options: { dateStr?: string; force?: boolean; dryRun?: boolean } = {}) {
    const dateStr = options.dateStr || bogotaDate()
    const force = Boolean(options.force)
    const scheduler = this.digestScheduler()

    // Monday merge rule: if the Hunt recap already went out standalone today, wait until tomorrow.
    if (!force && isMonday(dateStr) && this.storage.getEventsSince) {
      const weekKey = huntWeekKey(previousClosedWeekStart(dateStr))
      const recent = await this.storage.getEventsSince(`${addDaysIso(dateStr, -1)}T00:00:00Z`)
      if (recent.some(e => e.dedupeKey === weekKey && e.status === 'sent')) {
        return { sent: false, reason: 'monday_hunt_recap_already_sent', dryRun: Boolean(options.dryRun), digestEnqueued: false, recordsEnqueued: 0, dispatchResult: { processed: 0, sent: 0, skipped: 0, failed: 0 } }
      }
    }

    const ev = await scheduler.evaluate(dateStr, force)
    const built = scheduler.buildDigestEvent(ev)
    const summary = {
      decision: ev.decision,
      signals: ev.signals,
      dedupeKey: built.event.dedupeKey,
      fromDate: ev.fromDate,
      toDate: dateStr,
      lastDigestDate: ev.lastDigestDate,
      recordsDetected: ev.recordEvents.length
    }

    if (options.dryRun) {
      return { ...summary, sent: false, dryRun: true, preview: ev.decision.send ? renderSmartDigestMessage(built.event.payload).text : null, digestEnqueued: false, recordsEnqueued: 0, dispatchResult: { processed: 0, sent: 0, skipped: 0, failed: 0 } }
    }

    const recordsEnqueued = await this.enqueueAll(ev.recordEvents)
    let digestEnqueued = false
    if (ev.decision.send) {
      digestEnqueued = Boolean(await this.storage.enqueueEvent(built.event))
      if (digestEnqueued) await this.storage.saveSnapshot(built.state, 'digest')
    }
    await this.snapshotService.saveSnapshot(digestEnqueued ? built.state : ev.current, 'milestone')
    const dispatchResult = await this.outboxService.processOutbox()
    return { ...summary, sent: digestEnqueued, dryRun: false, digestEnqueued, recordsEnqueued, dispatchResult }
  }

  /**
   * Weekly cron (Monday 9:00 Bogotá): Facto Hunt recap of the Monday–Sunday week just closed.
   * Merge mechanism: on Mondays this cycle also evaluates the smart digest; if it would be sent,
   * the recap is embedded in the digest (single message) and the `hunt_week:*` event is kept as
   * `skipped` ("merged_into_digest") for idempotency. The 23:00 digest run then hits the 2-day minimum.
   */
  async runHuntWeeklyCycle(options: { dateStr?: string; weekStart?: string; dryRun?: boolean; mergeDigest?: boolean } = {}) {
    const today = options.dateStr || bogotaDate()
    const weekStart = options.weekStart || previousClosedWeekStart(today)
    const entries = await this.huntSource.getWeekEntries(weekStart)
    const huntEvent = detectHuntWeeklyRecap(weekStart, entries)
    const empty = { processed: 0, sent: 0, skipped: 0, failed: 0 }
    if (!huntEvent) {
      return { status: 'empty_week' as const, weekStart, dedupeKey: huntWeekKey(weekStart), merged: false, dispatchResult: empty }
    }

    const scheduler = this.digestScheduler()
    const ev = options.mergeDigest !== false && isMonday(today) ? await scheduler.evaluate(today) : null
    const merge = Boolean(ev?.decision.send)
    const mergedBuilt = merge && ev ? scheduler.buildDigestEvent(ev, huntEvent.payload) : null

    if (options.dryRun) {
      const preview = mergedBuilt ? renderSmartDigestMessage(mergedBuilt.event.payload).text : renderHuntWeeklyRecapMessage(huntEvent.payload).text
      return { status: 'preview' as const, weekStart, dedupeKey: huntEvent.dedupeKey, merged: merge, digestDecision: ev?.decision ?? null, preview, dispatchResult: empty }
    }

    const savedHunt = await this.storage.enqueueEvent(huntEvent)
    if (!savedHunt) {
      return { status: 'already_sent' as const, weekStart, dedupeKey: huntEvent.dedupeKey, merged: false, dispatchResult: empty }
    }

    let merged = false
    if (mergedBuilt && ev) {
      await this.enqueueAll(ev.recordEvents)
      const savedDigest = await this.storage.enqueueEvent(mergedBuilt.event)
      if (savedDigest) {
        merged = true
        await this.storage.updateEventStatus(savedHunt.id, { status: 'skipped', skipReason: 'merged_into_digest' })
        await this.storage.saveSnapshot(mergedBuilt.state, 'digest')
        await this.snapshotService.saveSnapshot(mergedBuilt.state, 'milestone')
      }
    }

    const dispatchResult = await this.outboxService.processOutbox()
    return { status: merged ? 'merged' as const : 'enqueued' as const, weekStart, dedupeKey: huntEvent.dedupeKey, merged, digestDecision: ev?.decision ?? null, dispatchResult }
  }

  private _huntNotifier?: HuntNotifierService

  /** Facto Hunt reactive notifier (hunt_launch, hunt_votes_milestone). */
  get huntNotifier(): HuntNotifierService {
    if (!this._huntNotifier) {
      this._huntNotifier = new HuntNotifierService({
        storage: this.storage,
        telegramClient: this.telegramClient,
        antiSpam: this.antiSpam
      })
    }
    return this._huntNotifier
  }

  set huntNotifier(service: HuntNotifierService) {
    this._huntNotifier = service
  }

  /** Reactively announces a published Hunt entry (replaces new_startup for /hunt/submit). */
  async notifyHuntLaunchReactive(entryId: string) {
    const result = await this.huntNotifier.notifyHuntLaunch(entryId)
    await this.flushPendingOutbox()
    return result
  }

  /**
   * Sends any generic outbox events already due (deferred by silence hours or
   * cooldowns) piggy-backing on reactive traffic, so no frequent cron is needed.
   */
  async flushPendingOutbox(): Promise<void> {
    try {
      await this.outboxService.processOutbox()
    } catch (err) {
      console.error('[NotifierOrchestrator] outbox flush failed:', err)
    }
  }

  /** Reactively announces a Hunt votes milestone after hunt_cast_vote. */
  async notifyHuntVotesMilestoneReactive(options: { entryId: string; previousVotes: number; votes: number; position?: number | null }) {
    const result = await this.huntNotifier.notifyHuntVotesMilestone(options)
    await this.flushPendingOutbox()
    return result
  }
}
