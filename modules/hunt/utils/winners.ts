// Regla de "Ganadores anteriores" (riel derecho): ranking total por votos de todos los lanzamientos
// publicados de Hunt (cualquier fecha de lanzamiento, incluida la semana en curso y hoy), sin ventana de
// semanas ni de días. Solo entran lanzamientos con vote_score > 0, ordenados con compareHuntRank:
// vote_score DESC, upvotes DESC, rating_average DESC NULLS LAST, launched_at ASC, id ASC (el mismo orden de /hunt).
// El endpoint aplica el mismo orden y filtro en SQL; pickTopWinners es la versión pura de esa regla.

export const HUNT_WINNERS_DEFAULT_LIMIT = 5
export const HUNT_WINNERS_MAX_LIMIT = 10

export interface HuntWinnerRow {
  id: string
  launch_date: string
  launched_at?: string | null
  vote_score: number | null
  upvotes_count: number | null
  rating_average: number | string | null
}

export function normalizeWinnersLimit(value: unknown): number {
  const limit = Number(value)
  if (!Number.isInteger(limit) || limit < 1) return HUNT_WINNERS_DEFAULT_LIMIT
  return Math.min(limit, HUNT_WINNERS_MAX_LIMIT)
}

function num(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

export function compareHuntRank(a: HuntWinnerRow, b: HuntWinnerRow): number {
  const ra = a.rating_average === null || a.rating_average === undefined ? null : num(a.rating_average)
  const rb = b.rating_average === null || b.rating_average === undefined ? null : num(b.rating_average)
  return num(b.vote_score) - num(a.vote_score)
    || num(b.upvotes_count) - num(a.upvotes_count)
    || (ra === rb ? 0 : ra === null ? 1 : rb === null ? -1 : rb - ra)
    || String(a.launched_at ?? '').localeCompare(String(b.launched_at ?? ''))
    || String(a.id).localeCompare(String(b.id))
}

/** Top `limit` lanzamientos con vote_score > 0 según compareHuntRank. No depende del orden de `rows`. */
export function pickTopWinners<T extends HuntWinnerRow>(rows: T[], limit = HUNT_WINNERS_DEFAULT_LIMIT): T[] {
  return rows
    .filter(row => num(row.vote_score) > 0)
    .sort(compareHuntRank)
    .slice(0, Math.max(0, limit))
}
