import { NotifierOrchestrator } from '../../services/notifier.orchestrator'
import { assertSecret, matchesSecret, requireMethod } from '~/server/utils/secretGuard'
import { isMonday, isValidIsoDate } from '~/modules/hunt/utils/week'

/**
 * Resumen semanal de Facto Hunt (Vercel Cron `0 14 * * 1`).
 * Autenticación: `Authorization: Bearer <CRON_SECRET>` o `<ADMIN_SECRET_KEY>`.
 * Query: ?dryRun=true, ?start=YYYY-MM-DD (lunes), ?date=YYYY-MM-DD, ?merge=false.
 */
export default defineEventHandler(async (event) => {
  requireMethod(event, ['GET', 'POST'])

  const isAdmin = matchesSecret(event, process.env.ADMIN_SECRET_KEY, { headerNames: ['authorization', 'x-admin-key'] })
  if (!isAdmin) {
    assertSecret(event, process.env.CRON_SECRET, { headerNames: ['authorization'] })
  }

  const query = getQuery(event)
  if (typeof query.start === 'string' && !isMonday(query.start)) {
    throw createError({ statusCode: 400, statusMessage: 'start must be a valid Monday (YYYY-MM-DD)', data: { code: 'invalid_start' } })
  }
  if (typeof query.date === 'string' && !isValidIsoDate(query.date)) {
    throw createError({ statusCode: 400, statusMessage: 'date must be a valid YYYY-MM-DD', data: { code: 'invalid_date' } })
  }
  const isDryRun = query.dryRun === 'true' || query.dryRun === '1'
  const orchestrator = new NotifierOrchestrator({ dryRun: isDryRun ? true : undefined })

  try {
    const result = await orchestrator.runHuntWeeklyCycle({
      dateStr: typeof query.date === 'string' ? query.date : undefined,
      weekStart: typeof query.start === 'string' ? query.start : undefined,
      dryRun: isDryRun,
      mergeDigest: query.merge !== 'false'
    })
    return { success: true, data: result }
  } catch (err) {
    console.error('[notifier/hunt-weekly] error:', (err as Error)?.message)
    throw createError({ statusCode: 500, statusMessage: 'Error ejecutando el resumen semanal de Hunt' })
  }
})
