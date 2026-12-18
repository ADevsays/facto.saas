import type { H3Event } from 'h3'
import { supabase } from '~/server/lib/supabase'
import { huntIpPrefix, huntLimitDigest } from '~/modules/hunt/server/services/rate-limit.service'
import { domainWithParents, emailDomain, isPublicEmailDomain, registrableDomain } from '../../utils/email-domain'

export { emailDomain, normalizeFounderEmail, PUBLIC_EMAIL_DOMAINS } from '../../utils/email-domain'

const IP_ACTION = 'saas_submit_ip'
const IP_LIMIT = 6
const IP_WINDOW_SECONDS = 60 * 60

const DOMAIN_ACTION = 'saas_submit_domain'
const DOMAIN_WINDOW_SECONDS = 24 * 60 * 60
/** Hasta 2 altas por dominio registrable en 24h. La 3.ª y la 4.ª reciben 429. */
const DOMAIN_SOFT_LIMIT = 2
/** Contador total de intentos del dominio. Al superarlo (5.º intento) el dominio se veta temporalmente. */
const DOMAIN_HARD_LIMIT = 4
/** El veto automático caduca: así nadie puede vetar para siempre el dominio de otra empresa. */
const AUTO_BLOCK_SECONDS = 7 * 24 * 60 * 60

function guardUnavailable(reason: string): never {
  console.error(`[SubmissionGuard] ${reason}`)
  throw createError({ statusCode: 503, statusMessage: 'No pudimos procesar el registro ahora. Inténtalo en unos minutos.', data: { code: 'guard_unavailable' } })
}

/**
 * Consume una unidad del bucket en el RPC persistente de Hunt. true si está dentro del límite.
 * Si la BD falla, el alta no pasa (fail-closed): sin BD tampoco se podría guardar la startup.
 */
async function consume(key: string, action: string, limit: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await supabase.rpc('consume_hunt_rate_limit', {
    p_bucket_key: key,
    p_action: action,
    p_limit: limit,
    p_window_seconds: windowSeconds
  })
  if (error) guardUnavailable(`rate limit query failed: ${error.message}`)
  return data === true
}

/** true si el dominio o alguno de sus padres tiene un veto vigente (manual sin caducidad o automático sin caducar). */
async function isBlockedDomain(domain: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('blocked_email_domains')
    .select('domain')
    .in('domain', domainWithParents(domain))
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .limit(1)
  if (error) guardUnavailable(`blocked domain query failed: ${error.message}`)
  return (data?.length ?? 0) > 0
}

/** Veto automático temporal. Nunca rebaja un veto manual (permanente) a uno que caduca. */
async function blockDomainAutomatically(domain: string) {
  const { data: existing, error: readError } = await supabase
    .from('blocked_email_domains')
    .select('reason')
    .eq('domain', domain)
    .maybeSingle()
  if (readError) return console.error('[SubmissionGuard] automatic domain block lookup failed', readError.message)
  if (existing?.reason === 'manual') return
  const expiresAt = new Date(Date.now() + AUTO_BLOCK_SECONDS * 1000).toISOString()
  const { error } = await supabase
    .from('blocked_email_domains')
    .upsert({ domain, reason: 'auto', expires_at: expiresAt, created_at: new Date().toISOString() }, { onConflict: 'domain' })
  if (error) console.error('[SubmissionGuard] automatic domain block failed', error.message)
}

/**
 * Límite por bloque de red (/24 IPv4, /48 IPv6), igual que Hunt: rotar direcciones del mismo bloque no sirve.
 * La clave es un HMAC con el secreto de Hunt; si falta el secreto, huntLimitDigest lanza 503 (fail-closed).
 */
async function enforceIpLimit(event: H3Event) {
  const prefix = huntIpPrefix(event)
  if (prefix === 'unknown') console.warn('[SubmissionGuard] client IP unavailable, using shared bucket')
  const bucketKey = `ip:${huntLimitDigest(event, 'saas-submit-ip', prefix)}`
  if (!await consume(bucketKey, IP_ACTION, IP_LIMIT, IP_WINDOW_SECONDS)) {
    setResponseHeader(event, 'Retry-After', IP_WINDOW_SECONDS)
    throw createError({ statusCode: 429, statusMessage: 'Rate limit exceeded', data: { code: 'rate_limited' } })
  }
}

/**
 * Dos buckets con la misma acción y ventana: el primero cuenta hasta 2 y el segundo hasta 4.
 * Cada intento consume ambos, así que el segundo lleva el total de intentos del dominio.
 */
async function domainGate(event: H3Event, domain: string): Promise<'ok' | 'shadow'> {
  const [withinSoft, withinHard] = await Promise.all([
    consume(`domain:${domain}`, DOMAIN_ACTION, DOMAIN_SOFT_LIMIT, DOMAIN_WINDOW_SECONDS),
    consume(`domain-cap:${domain}`, DOMAIN_ACTION, DOMAIN_HARD_LIMIT, DOMAIN_WINDOW_SECONDS)
  ])
  if (withinSoft) return 'ok'
  if (withinHard) {
    setResponseHeader(event, 'Retry-After', DOMAIN_WINDOW_SECONDS)
    throw createError({
      statusCode: 429,
      statusMessage: 'Ya recibimos varias startups de este dominio hoy. Si es un error, escríbenos.',
      data: { code: 'domain_rate_limited' }
    })
  }
  await blockDomainAutomatically(domain)
  return 'shadow'
}

/**
 * Decide si un alta nueva se guarda ('ok') o se descarta en silencio ('shadow'). Lanza 429 si excede un límite
 * y 503 si no puede comprobarlo. emailDomainValue debe venir ya canonizado por normalizeFounderEmail.
 * Orden: primero la IP (también cuentan los envíos de dominios vetados), luego el veto y al final el cupo
 * del dominio registrable (los subdominios comparten cupo y veto con su dominio principal).
 */
export async function guardSubmission(event: H3Event, emailDomainValue: string): Promise<'ok' | 'shadow'> {
  if (!emailDomainValue) throw createError({ statusCode: 422, statusMessage: 'A valid founder email is required', data: { code: 'invalid_founder_email' } })
  await enforceIpLimit(event)
  if (await isBlockedDomain(emailDomainValue)) return 'shadow'
  const registrable = registrableDomain(emailDomainValue)
  // Proveedores públicos (y subdominios inventados como x.gmail.com) nunca se cuentan ni se vetan por dominio:
  // si no, cinco envíos con a@x.gmail.com dejarían vetado Gmail entero.
  if (isPublicEmailDomain(emailDomainValue) || isPublicEmailDomain(registrable)) return 'ok'
  return domainGate(event, registrable)
}

/**
 * true si el correo pertenece a un dominio vetado. Para decidir si se envían correos o avisos (p. ej. al aprobar
 * startups de un dominio vetado que el admin decide publicar): si la consulta falla, responde false.
 */
export async function isFounderEmailBlocked(email: string | null | undefined): Promise<boolean> {
  const domain = email ? emailDomain(email) : ''
  if (!domain) return false
  try {
    return await isBlockedDomain(domain)
  } catch {
    return false
  }
}
