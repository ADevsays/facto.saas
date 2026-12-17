export const BRAND = 'Facto'

const TRAILING_BRAND = /(?:\s*[|·—-]\s*Facto)+\s*$/i
const HAS_BRAND = /\bFacto\b/i

/**
 * Normaliza el título de la pestaña para que la marca aparezca una sola vez.
 * - Sin título -> "Facto".
 * - Colapsa sufijos repetidos ("X | Facto | Facto" -> "X | Facto").
 * - Si el título ya nombra a Facto en cualquier parte ("Estadísticas de Facto Hoy",
 *   "Nombre | Facto Hunt") se respeta tal cual: nunca se borra la palabra Facto.
 * - appendBrand=true añade " | Facto" solo cuando el título no la menciona.
 */
export function formatPageTitle(title?: string | null, appendBrand = true): string {
  const raw = (title ?? '').replace(/\s+/g, ' ').trim()
  if (!raw) return BRAND
  const hadSuffix = TRAILING_BRAND.test(raw)
  const base = raw.replace(TRAILING_BRAND, '').trim()
  if (!base || base.toLowerCase() === BRAND.toLowerCase()) return BRAND
  if (hadSuffix) return `${base} | ${BRAND}`
  if (HAS_BRAND.test(base) || !appendBrand) return base
  return `${base} | ${BRAND}`
}
