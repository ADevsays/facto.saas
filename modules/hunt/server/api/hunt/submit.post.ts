import type { H3Event } from 'h3'
import publishHandler from '~/modules/add-saas/server/api/publish.post'
import { enforceHuntLimit, huntLimitDigest } from '../../services/rate-limit.service'
import { readHuntBody, requireHunt } from '../../utils/http'

const SUBMIT_MAX_BYTES = 12 * 1024 * 1024

export default defineEventHandler(async (event) => {
  requireHunt(event)
  // Se lee el cuerpo para tomar el email del fundador y limitar por email además de por IP.
  const body = await readHuntBody<{ founderEmail?: unknown }>(event, SUBMIT_MAX_BYTES)
  const founderEmail = typeof body.founderEmail === 'string' ? body.founderEmail.trim().toLowerCase() : ''
  await enforceHuntLimit(
    event,
    null,
    'submit',
    0,
    20,
    3600,
    founderEmail ? [{ key: `email:${huntLimitDigest(event, 'submit-email', founderEmail)}`, limit: 5 }] : []
  )
  // publishHandler lee el cuerpo de nuevo: se entrega el mismo objeto ya leído (h3 usa event._requestBody).
  ;(event as H3Event & { _requestBody?: Buffer })._requestBody = Buffer.from(JSON.stringify(body))
  event.context.huntSubmitOnly = true
  return publishHandler(event)
})
