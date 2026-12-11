import { NOTIFIER_CONFIG } from '../../../const/config'

/**
 * Escapes HTML characters (&, <, >) to ensure valid parse_mode=HTML in Telegram.
 */
export function escapeHtml(text: string | null | undefined): string {
  if (!text) return ''
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Formats numbers into human-readable compact currency strings (e.g. $1K, $12.4K, $1.2M).
 */
export function formatCurrency(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  if (val === 0) return '$0'
  const abs = Math.abs(val)
  const sign = val < 0 ? '-' : ''

  if (abs >= 1_000_000) {
    const formatted = (abs / 1_000_000).toFixed(1).replace('.0', '')
    return `${sign}$${formatted}M`
  }
  if (abs >= 1_000) {
    const formatted = (abs / 1_000).toFixed(1).replace('.0', '')
    return `${sign}$${formatted}K`
  }
  return `${sign}$${Math.round(abs)}`
}

/**
 * Formats delta changes with +/- prefix (e.g. +$2.1K, -$500).
 */
export function formatCurrencyDelta(val: number): string {
  if (val === 0) return '$0'
  const prefix = val > 0 ? '+' : ''
  return `${prefix}${formatCurrency(val)}`
}

/**
 * Formats signed percentages (e.g. +18%, -5%).
 */
export function formatPercentage(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  const sign = val > 0 ? '+' : ''
  return `${sign}${Math.round(val)}%`
}

/**
 * Formats numbers with thousand separators (e.g. 1.240).
 */
export function formatInteger(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '0'
  return new Intl.NumberFormat('es-CO').format(Math.round(val))
}

/**
 * Formats date into Spanish short month (e.g. "28 sep").
 */
export function formatDateSpanish(dateInput: Date | string, timezone = NOTIFIER_CONFIG.defaultTimezone): string {
  const d = typeof dateInput === 'string'
    ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? `${dateInput}T12:00:00Z` : dateInput)
    : dateInput
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
    timeZone: timezone
  }).format(d).replace('.', '')
}

export function buildUtmUrl(path: string, campaign: string): string {
  let baseUrl = (NOTIFIER_CONFIG.baseSiteUrl || 'https://www.factosaas.com').trim().replace(/\/$/, '')
  if (!/^https?:\/\//i.test(baseUrl)) {
    baseUrl = baseUrl.includes('localhost') ? `http://${baseUrl}` : `https://${baseUrl}`
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`
  const separator = cleanPath.includes('?') ? '&' : '?'
  return `${baseUrl}${cleanPath}${separator}utm_source=${NOTIFIER_CONFIG.utmSource}&utm_medium=${NOTIFIER_CONFIG.utmMedium}&utm_campaign=${campaign}`
}

export function buildUtmLink(path: string, campaign: string, label: string): string {
  const fullUrl = buildUtmUrl(path, campaign)
  return `<a href="${fullUrl}">${escapeHtml(label)}</a>`
}

/**
 * Splits a long HTML message into valid chunks <= maxLength (4096)
 * splitting along section/line boundaries without breaking tags.
 */
// Límite práctico para Telegram (4096) con margen para entidades HTML.
export const TELEGRAM_TEXT_LIMIT = 4000

// Parte una línea demasiado larga en trozos ≤ maxLength, cortando en espacio cuando se puede.
function splitLongLine(line: string, maxLength: number): string[] {
  const pieces: string[] = []
  let rest = line
  while (rest.length > maxLength) {
    let cut = rest.lastIndexOf(' ', maxLength)
    if (cut <= 0) cut = maxLength
    pieces.push(rest.slice(0, cut))
    rest = rest.slice(cut).replace(/^ /, '')
  }
  if (rest) pieces.push(rest)
  return pieces
}

export function splitMessageIntoChunks(text: string, maxLength: number = NOTIFIER_CONFIG.maxMessageLength): string[] {
  const limit = Math.max(1, Math.min(maxLength, TELEGRAM_TEXT_LIMIT))
  if (text.length <= limit) return [text]

  const chunks: string[] = []
  let currentChunk = ''

  for (const para of text.split('\n\n')) {
    const candidate = currentChunk ? `${currentChunk}\n\n${para}` : para
    if (candidate.length <= limit) {
      currentChunk = candidate
      continue
    }
    if (currentChunk) {
      chunks.push(currentChunk)
      currentChunk = ''
    }
    if (para.length <= limit) {
      currentChunk = para
      continue
    }
    // Párrafo demasiado grande: por líneas, y cada línea que aún exceda se parte.
    for (const rawLine of para.split('\n')) {
      const pieces = rawLine.length <= limit ? [rawLine] : splitLongLine(rawLine, limit)
      for (const line of pieces) {
        const lineCandidate = currentChunk ? `${currentChunk}\n${line}` : line
        if (lineCandidate.length <= limit) {
          currentChunk = lineCandidate
        } else {
          if (currentChunk) chunks.push(currentChunk)
          currentChunk = line
        }
      }
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk)
  }

  return chunks.length ? chunks : [text]
}
