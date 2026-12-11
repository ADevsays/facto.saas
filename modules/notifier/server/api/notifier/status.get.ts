import { NotifierOrchestrator } from '../../services/notifier.orchestrator'
import { NOTIFIER_CONFIG } from '../../../const/config'

import { assertSecret, requireMethod } from '~/server/utils/secretGuard'

export default defineEventHandler(async (event) => {
  requireMethod(event, ['GET'])
  assertSecret(event, process.env.ADMIN_SECRET_KEY, { headerNames: ['authorization', 'x-admin-key'] })

  const orchestrator = new NotifierOrchestrator()
  const todayStr = new Date().toISOString().substring(0, 10)

  try {
    const latestSnapshot = await orchestrator.snapshotService.getLatestSnapshot('milestone')
    const pendingEvents = await orchestrator.storage.getPendingEvents(20)
    const sentMilestonesToday = await orchestrator.storage.countSentMilestonesToday(todayStr)
    const isSilence = orchestrator.antiSpam.isSilenceHour()

    return {
      success: true,
      data: {
        config: {
          timezone: NOTIFIER_CONFIG.defaultTimezone,
          digestHour: NOTIFIER_CONFIG.digestHour,
          maxDailyMilestones: NOTIFIER_CONFIG.maxDailyMilestones,
          silenceHours: NOTIFIER_CONFIG.silenceHours,
          isDryRun: orchestrator.telegramClient.isDryRun(),
          isConfigured: orchestrator.telegramClient.isConfigured()
        },
        status: {
          isSilenceHourNow: isSilence,
          sentMilestonesToday,
          pendingEventsCount: pendingEvents.length,
          lastSnapshotDate: latestSnapshot?.date || null,
          lastSnapshotTimestamp: latestSnapshot?.timestamp || null,
          totalRankedStartups: latestSnapshot?.ranking?.length || 0,
          globalRevenue: latestSnapshot?.global?.totalRevenue || 0
        },
        pendingQueue: pendingEvents.map(e => ({
          id: e.id,
          eventType: e.eventType,
          dedupeKey: e.dedupeKey,
          priority: e.priority,
          attempts: e.attempts,
          lastError: e.lastError,
          scheduledFor: e.scheduledFor
        }))
      }
    }
  } catch (err) {
    console.error('[notifier/status] error:', (err as Error)?.message)
    throw createError({ statusCode: 500, statusMessage: 'Error consultando el estado del notifier' })
  }
})
