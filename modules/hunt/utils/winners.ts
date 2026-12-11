// Regla de "Ganadores anteriores" (riel derecho):
// el ganador de cada día de lanzamiento ya cerrado (launch_date < hoy en America/Bogota),
// del más reciente al más antiguo, hasta `limit` días. Así la tarjeta nunca se vacía
// mientras exista al menos un lanzamiento publicado en el pasado, aunque no haya
// lanzamientos en los últimos 7 días. El ganador de un día sigue el orden de /hunt:
// vote_score DESC, upvotes DESC, rating_average DESC NULLS LAST, launched_at ASC, id ASC.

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

export function pickRecentWinners<T extends HuntWinnerRow>(rows: T[], today: string, limit = HUNT_WINNERS_DEFAULT_LIMIT): T[] {
  const byDay = new Map<string, T>()
  for (const row of rows) {
    if (!row?.launch_date || row.launch_date >= today) continue
    const current = byDay.get(row.launch_date)
    if (!current || compareHuntRank(row, current) < 0) byDay.set(row.launch_date, row)
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, Math.max(0, limit))
    .map(([, row]) => row)
}
