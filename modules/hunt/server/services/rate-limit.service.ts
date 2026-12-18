import { createHmac } from 'node:crypto'
import { isIPv4, isIPv6 } from 'node:net'
import type { H3Event } from 'h3'
import { supabase } from '~/server/lib/supabase'
import { getHuntClientIp } from './voter-key.service'

function abuseSecret(event: H3Event) {
  const config = useRuntimeConfig(event)
  const secret = String(config.huntIpHashSecret || '')
  if (secret.length < 32) throw createError({ statusCode: 503, statusMessage: 'Hunt abuse controls are not configured' })
  return secret
}

/** Digest HMAC de un valor sensible (p. ej. un email) para usarlo como clave de límite sin guardarlo en claro. */
export function huntLimitDigest(event: H3Event, scope: string, value: string) {
  return createHmac('sha256', abuseSecret(event)).update(`${scope}|${value}`).digest('hex')
}

/**
 * Límites de Hunt. actorId puede ser null (todavía no hay cookie de actor): en ese caso no se aplica el
 * límite por actor, pero sí el de IP y los extraBuckets (p. ej. por email de fundador).
 * La IP sale de x-vercel-forwarded-for o del socket; nunca del primer valor de X-Forwarded-For,
 * que el cliente puede rotar.
 */
export async function enforceHuntLimit(
  event: H3Event,
  actorId: string | null,
  action: string,
  actorLimit: number,
  ipLimit: number,
  windowSeconds: number,
  extraBuckets: { key: string; limit: number }[] = []
) {
  const secret = abuseSecret(event)
  const prefix = huntIpPrefix(event)
  const ipDigest = createHmac('sha256', secret).update(prefix).digest('hex')
  const buckets: { key: string; limit: number }[] = [
    ...(actorId ? [{ key: `actor:${actorId}`, limit: actorLimit }] : []),
    ...(prefix === 'unknown' ? [] : [{ key: `ip:${ipDigest}`, limit: ipLimit }]),
    ...extraBuckets
  ]
  const checks = await Promise.all(buckets.map(bucket => supabase.rpc('consume_hunt_rate_limit', {
    p_bucket_key: bucket.key,
    p_action: action,
    p_limit: bucket.limit,
    p_window_seconds: windowSeconds
  })))
  if (checks.some(({ error, data }) => error || data !== true)) {
    setResponseHeader(event, 'Retry-After', windowSeconds)
    throw createError({ statusCode: 429, statusMessage: 'Rate limit exceeded', data: { code: 'rate_limited' } })
  }
}

/**
 * Bloque de red del cliente: /24 en IPv4 y /48 en IPv6 (un sitio). Con /64 un solo cliente rota ~65.000
 * subredes y evade los topes. Devuelve 'unknown' si no hay IP utilizable.
 */
export function huntIpPrefix(event: H3Event): string {
  const ip = getHuntClientIp(event) || ''
  const normalizedIp = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1] || ip
  if (isIPv4(normalizedIp)) return `${normalizedIp.split('.').slice(0, 3).join('.')}.0/24`
  if (isIPv6(normalizedIp)) return `${expandIpv6(normalizedIp).slice(0, 3).join(':')}::/48`
  return 'unknown'
}

function expandIpv6(ip: string) {
  const halves = ip.toLowerCase().split('::')
  const left = halves[0] ? halves[0].split(':') : []
  const right = halves[1] ? halves[1].split(':') : []
  const zeros = Math.max(0, 8 - left.length - right.length)
  return [...left, ...Array(zeros).fill('0'), ...right].map(part => part.padStart(4, '0'))
}
