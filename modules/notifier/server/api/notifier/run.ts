import { NotifierOrchestrator } from '../../services/notifier.orchestrator'
import { assertSecret, requireMethod } from '~/server/utils/secretGuard'

/**
 * MANUAL / DIAGNOSTIC trigger only (solo secreto de admin).
 * No cron calls this endpoint anymore (the 15-min cron was removed in 64ea2cd).
 * Ranking moves are now detected reactively after every persisted `mrr` write
 * (see services/ranking-move-notifier.service.ts). Country/visits records move to
 * the daily cron. Use `?dryRun=1` to inspect what the full cycle would emit.
 */
export default defineEventHandler(async (event) => {
  requireMethod(event, ['GET', 'POST'])
  assertSecret(event, process.env.ADMIN_SECRET_KEY, { headerNames: ['authorization', 'x-admin-key'] })

  const query = getQuery(event)
  const isDryRun = query.dryRun === 'true' || query.dryRun === '1'

  const orchestrator = new NotifierOrchestrator({
    dryRun: isDryRun ? true : undefined
  })

  try {
    const result = await orchestrator.runMilestoneCycle()
    return {
      success: true,
      data: result
    }
  } catch (err) {
    console.error('[notifier/run] error:', (err as Error)?.message)
    throw createError({ statusCode: 500, statusMessage: 'Error ejecutando el ciclo del notifier' })
  }
})
