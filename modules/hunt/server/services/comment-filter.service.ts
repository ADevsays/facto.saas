export interface CommentFilterResult {
  decision: 'allow' | 'review' | 'reject'
  normalizedBody: string
  reason?: 'empty' | 'too_long' | 'profanity' | 'spam' | 'duplicate' | 'too_many_links' | 'personal_data'
}

const REVIEW_TERMS = /\b(?:fuck(?:ing)?|shit|bitch|asshole|puta|puto|mierda|cabr[oó]n|cabr[oó]na|pendej[oa]s?|malparid[oa])\b/i

export function countLinks(text: string) {
  // Una URL con esquema o www cuenta una sola vez (antes "https://a.com" sumaba dos); después se cuentan dominios sueltos.
  let count = 0
  const rest = text.replace(/(?:https?:\/\/|www\.)\S+/gi, () => { count++; return ' ' })
  return count + (rest.match(/\b[a-z0-9-]+\.(?:com|net|org|io|co|dev|app)\b/gi) || []).length
}

export function filterHuntComment(raw: unknown, previousBodies: string[] = []): CommentFilterResult {
  if (typeof raw !== 'string') return { decision: 'reject', normalizedBody: '', reason: 'empty' }
  const normalizedBody = raw.normalize('NFKC').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\uFEFF]/g, '').trim().replace(/\n{4,}/g, '\n\n\n')
  if (normalizedBody.length < 2) return { decision: 'reject', normalizedBody, reason: 'empty' }
  if (normalizedBody.length > 2000) return { decision: 'reject', normalizedBody, reason: 'too_long' }
  if (countLinks(normalizedBody) > 2) return { decision: 'reject', normalizedBody, reason: 'too_many_links' }
  if (previousBodies.some(body => body.normalize('NFKC').trim().toLowerCase() === normalizedBody.toLowerCase())) return { decision: 'reject', normalizedBody, reason: 'duplicate' }
  if (/(.)\1{14,}/u.test(normalizedBody) || /\b(\w+)(?:\s+\1){4,}\b/iu.test(normalizedBody)) return { decision: 'review', normalizedBody, reason: 'spam' }
  if (/\b(?:password|api[_ -]?key|secret|token)\s*[:=]\s*\S+/i.test(normalizedBody) || /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(normalizedBody) || /(?:\+?\d[\s().-]*){9,}/.test(normalizedBody)) return { decision: 'reject', normalizedBody, reason: 'personal_data' }
  if (/\b(?:i will kill|i will hurt|voy a matar|voy a hacer daño|te voy a matar)\b/i.test(normalizedBody)) return { decision: 'reject', normalizedBody, reason: 'personal_data' }
  if (REVIEW_TERMS.test(normalizedBody)) return { decision: 'review', normalizedBody, reason: 'profanity' }
  return { decision: 'allow', normalizedBody }
}

export const HUNT_LONG_DESCRIPTION_MAX = 2000

export interface LongDescriptionResult {
  ok: boolean
  /** Texto plano normalizado; null si quedó vacío (borra la descripción). */
  value: string | null
  reason?: 'too_long' | 'too_many_links'
}

/**
 * Valida la descripción detallada de Hunt: texto plano de hasta 2000 caracteres y la misma regla de
 * enlaces que los comentarios (máximo dos). No se interpreta HTML: se guarda literal y la UI lo escapa.
 */
export function filterHuntLongDescription(raw: unknown): LongDescriptionResult {
  if (raw === null || raw === undefined) return { ok: true, value: null }
  if (typeof raw !== 'string') return { ok: false, value: null, reason: 'too_long' }
  const value = raw.normalize('NFKC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F​-‏﻿]/g, '').trim().replace(/\n{4,}/g, '\n\n\n')
  if (!value) return { ok: true, value: null }
  if (value.length > HUNT_LONG_DESCRIPTION_MAX) return { ok: false, value, reason: 'too_long' }
  if (countLinks(value) > 2) return { ok: false, value, reason: 'too_many_links' }
  return { ok: true, value }
}
