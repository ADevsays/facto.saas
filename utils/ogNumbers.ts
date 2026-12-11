/**
 * Normaliza un contador (visitas, hitos) para las islands OG.
 * Acepta números o strings ya formateados ("1,234", "1.234") y nunca
 * devuelve NaN: valores ausentes, nulos o no numéricos pasan a 0.
 */
const THOUSANDS_RE = /^\d{1,3}(?:[.,]\d{3})+$/

export function normalizeOgCount(value: unknown): number {
  let n: number
  if (typeof value === 'number') {
    n = value
  } else if (typeof value === 'string') {
    const s = value.trim()
    if (!s) return 0
    // "1,234" / "1.234" / "12,345,678": separadores de miles. Otros decimales ("1.5") se parsean como número.
    n = THOUSANDS_RE.test(s) ? Number(s.replace(/[.,]/g, '')) : Number(s)
  } else {
    return 0
  }
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.floor(n)
}

/** Formatea un contador para la OG con separador de miles estable (en-US). */
export function formatOgCount(value: unknown, locale = 'en-US'): string {
  return normalizeOgCount(value).toLocaleString(locale)
}
