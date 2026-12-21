export interface MoreStartupItem {
  id: string
  slug: string
  name: string
  logoUrl: string | null
  websiteUrl: string | null
  category: string
  score?: number | null
  views?: number | null
}

/**
 * Las `count` startups que siguen a la actual dentro de `ranked` (ya ordenado).
 * Si la actual está entre las últimas, da la vuelta desde el inicio. Nunca devuelve la actual ni repetidos.
 * Si la actual no aparece en el listado, devuelve las primeras `count`.
 */
export function pickNextStartups<T extends { id: string }>(ranked: T[], currentId: string, count = 3): T[] {
  const unique = ranked.filter((item, index) => ranked.findIndex(other => other.id === item.id) === index)
  const others = unique.filter(item => item.id !== currentId)
  const wanted = Math.min(count, others.length)
  if (wanted <= 0) return []
  const currentIndex = unique.findIndex(item => item.id === currentId)
  if (currentIndex === -1) return others.slice(0, wanted)
  const result: T[] = []
  for (let step = 1; result.length < wanted && step <= unique.length; step++) {
    const candidate = unique[(currentIndex + step) % unique.length]
    if (candidate && candidate.id !== currentId) result.push(candidate)
  }
  return result
}

/** Tamaño de la reserva que entrega el servidor (una sola consulta pequeña, cacheada). */
export const MORE_STARTUPS_POOL_SIZE = 60
export const MORE_STARTUPS_RAIL_COUNT = 10
export const MORE_STARTUPS_FOOTER_COUNT = 3
/** Cuántas startups "cercanas" en el ranking compiten por las 10 de la tarjeta. */
export const MORE_STARTUPS_NEAR_WINDOW = 24

/** Hash de texto a entero de 32 bits (cyrb-like): estable entre servidor y navegador. */
export function hashSeed(text: string): number {
  let h = 1779033703 ^ text.length
  for (let i = 0; i < text.length; i++) { h = Math.imul(h ^ text.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19) }
  return (Math.imul(h ^ (h >>> 16), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0
}

/** Generador pseudoaleatorio con semilla (mulberry32): misma semilla → mismo orden. */
export function seededRandom(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function seededShuffle<T>(items: T[], seed: number): T[] {
  const random = seededRandom(seed)
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]] }
  return out
}

/**
 * Reparte la reserva entre la tarjeta lateral (10) y el pie de la ficha (3, siempre distintas de las 10).
 * - Tarjeta: las `NEAR_WINDOW` que siguen a la actual en el ranking (con vuelta al inicio), barajadas con semilla.
 * - Pie: tres al azar (con semilla) del resto de la reserva, ya sin las de la tarjeta.
 * El azar es determinista por `seed` (startup + día): sin recalcularse en cada visita ni cambiar entre recargas,
 * y se calcula en el navegador, sin coste de servidor.
 */
export function pickMoreStartups<T extends { id: string }>(pool: T[], currentId: string, seed: string,
  counts = { rail: MORE_STARTUPS_RAIL_COUNT, footer: MORE_STARTUPS_FOOTER_COUNT, window: MORE_STARTUPS_NEAR_WINDOW }): { rail: T[]; footer: T[] } {
  const unique = pool.filter((item, index) => pool.findIndex(other => other.id === item.id) === index)
  const currentIndex = unique.findIndex(item => item.id === currentId)
  const ordered = currentIndex === -1
    ? unique
    : [...unique.slice(currentIndex + 1), ...unique.slice(0, currentIndex)]
  const near = ordered.slice(0, Math.max(counts.window, counts.rail))
  const rail = seededShuffle(near, hashSeed(`${seed}:rail`)).slice(0, counts.rail)
  const used = new Set(rail.map(item => item.id))
  const footer = seededShuffle(ordered.filter(item => !used.has(item.id)), hashSeed(`${seed}:footer`)).slice(0, counts.footer)
  return { rail, footer }
}
