import { createHmac } from 'node:crypto'
import type { H3Event } from 'h3'

function firstForwardedValue(value: string | undefined) {
  return value?.split(',')[0]?.trim() || ''
}

/**
 * IP del cliente para claves de Hunt: x-vercel-forwarded-for (la fija el proxy de Vercel) y, si no existe,
 * el socket. No se usa x-forwarded-for: el cliente la controla y rotarla crearía claves nuevas sin límite.
 */
export function getHuntClientIp(event: H3Event) {
  return firstForwardedValue(getHeader(event, 'x-vercel-forwarded-for'))
    || getRequestIP(event)
    || ''
}

/**
 * Clave de votante: HMAC-SHA256 del id de actor (identidad emitida por el servidor en la cookie facto_hunt_actor).
 * No depende de ningún valor que envíe el cliente: la huella del navegador era libre y falsificable, así que
 * no protegía de nada y se ignora. Los topes por IP y por actor (ver vote.put.ts) acotan el volumen de votos.
 * Nunca se guardan IP ni identificadores en claro.
 */
export function getHuntVoterKey(event: H3Event, actorId: string) {
  if (typeof actorId !== 'string' || !actorId) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  const config = useRuntimeConfig(event)
  const secret = String(config.huntIdentitySecret || '')
  if (secret.length < 32) {
    throw createError({ statusCode: 503, statusMessage: 'Hunt identity is not configured', data: { code: 'hunt_unavailable' } })
  }
  return createHmac('sha256', secret)
    .update(`hunt-voter:v2|${actorId}`)
    .digest('hex')
}
