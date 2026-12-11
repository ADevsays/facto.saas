import { createHmac, timingSafeEqual } from 'node:crypto'

// Token firmado con HMAC que guarda el MRR verificado por el callback OAuth de MercadoPago.
// Formato: "<mrr>:<timestampMs>:<hmac>". Caduca a los 10 minutos.
const MAX_AGE_MS = 10 * 60 * 1000
const FUTURE_SKEW_MS = 60 * 1000
const MAX_MRR = 1_000_000_000

function signingKey(): string | null {
  const key = process.env.NUXT_ENCRYPTION_KEY
  return key && key.length >= 16 ? key : null
}

function sign(payload: string, key: string): string {
  return createHmac('sha256', key).update(payload).digest('hex')
}

export function signMpVerifiedMrr(mrr: number, nowMs = Date.now()): string | null {
  const key = signingKey()
  if (!key || !Number.isFinite(mrr) || mrr < 0) return null
  const mrrText = String(mrr)
  const tsText = String(nowMs)
  return `${mrrText}:${tsText}:${sign(`mp_mrr:${mrrText}:${tsText}`, key)}`
}

export function verifyMpVerifiedMrr(token: string | null | undefined, nowMs = Date.now()): number | null {
  const key = signingKey()
  if (!key || !token) return null

  const parts = token.split(':')
  if (parts.length !== 3) return null
  const [mrrText, tsText, signature] = parts

  const mrr = Number(mrrText)
  const ts = Number(tsText)
  if (!Number.isFinite(mrr) || mrr < 0 || mrr > MAX_MRR || !Number.isFinite(ts)) return null
  if (nowMs - ts > MAX_AGE_MS || ts - nowMs > FUTURE_SKEW_MS) return null

  const expected = Buffer.from(sign(`mp_mrr:${mrrText}:${tsText}`, key), 'utf8')
  const received = Buffer.from(signature || '', 'utf8')
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null

  return mrr
}
