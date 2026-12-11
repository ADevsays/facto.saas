import { NotifierOrchestrator } from '../../services/notifier.orchestrator'
import { assertSecret, matchesSecret, requireMethod } from '~/server/utils/secretGuard'
import { isValidIsoDate } from '~/modules/hunt/utils/week'

/**
 * Digest diario. Autenticación: `Authorization: Bearer <CRON_SECRET>` o `<ADMIN_SECRET_KEY>`.
 * `force=true` solo se acepta con el secreto de admin.
 */
export default defineEventHandler(async (event) => {
  requireMethod(event, ['GET', 'POST'])

  const adminOptions = { headerNames: ['authorization', 'x-admin-key'] as ('authorization' | 'x-admin-key')[] }
  const isAdmin = matchesSecret(event, process.env.ADMIN_SECRET_KEY, adminOptions)
  if (!isAdmin) {
    assertSecret(event, process.env.CRON_SECRET, { headerNames: ['authorization'] })
  }

  const query = getQuery(event)
  const isDryRun = query.dryRun === 'true' || query.dryRun === '1'
  if (typeof query.date === 'string' && !isValidIsoDate(query.date)) {
    throw createError({ statusCode: 400, statusMessage: 'date must be a valid YYYY-MM-DD', data: { code: 'invalid_date' } })
  }
  const targetDate = typeof query.date === 'string' ? query.date : undefined
  const isForce = isAdmin && (query.force === 'true' || query.force === '1')

  const orchestrator = new NotifierOrchestrator({
    dryRun: isDryRun ? true : undefined
  })

  try {
    // Smart digest: evaluates the novelty score and only sends when the scheduler allows it.
    // ?dryRun=true previews without writing; ?force=true (solo admin) skips the send rules.
    const result = await orchestrator.runSmartDigestCycle({ dateStr: targetDate, force: isForce, dryRun: isDryRun })
    return {
      success: true,
      data: result
    }
  } catch (err) {
    console.error('[notifier/digest] error:', (err as Error)?.message)
    throw createError({ statusCode: 500, statusMessage: 'Error ejecutando el digest diario' })
  }
})
