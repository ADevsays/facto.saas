const DAY_MS = 86_400_000
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function bogotaDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

export function addDays(iso: string, days: number) {
  return new Date(Date.parse(`${iso}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

export function mondayOf(iso: string) {
  const weekday = new Date(`${iso}T12:00:00Z`).getUTCDay() || 7
  return addDays(iso, 1 - weekday)
}

const MIN_WEEK_YEAR = 2024

// Fecha ISO real: el formato debe coincidir y la ida y vuelta por Date debe devolver la misma cadena
// (rechaza 2026-02-30 o 2026-13-01), con año mínimo de Hunt.
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return false
  return Number(value.slice(0, 4)) >= MIN_WEEK_YEAR
}

export function isMonday(value: unknown): value is string {
  return isValidIsoDate(value) && new Date(`${value}T12:00:00Z`).getUTCDay() === 1
}

// Cualquier valor inválido (formato, fecha imposible, año anterior a Hunt, futuro) cae a la semana actual.
export function resolveWeekStart(value: unknown, todayIso: string) {
  const current = mondayOf(todayIso)
  return isMonday(value) && value <= current ? value : current
}

export function lastWeekStarts(currentMonday: string, count: number) {
  return Array.from({ length: count }, (_, index) => addDays(currentMonday, -7 * (count - 1 - index)))
}

export function isoWeekYear(monday: string) {
  return Number(addDays(monday, 3).slice(0, 4))
}

export function isoWeekNumber(monday: string) {
  const firstMonday = mondayOf(`${isoWeekYear(monday)}-01-04`)
  return Math.round((Date.parse(`${monday}T12:00:00Z`) - Date.parse(`${firstMonday}T12:00:00Z`)) / (7 * DAY_MS)) + 1
}

/** Numbera las semanas desde el primer lanzamiento: la semana del primer lanzamiento es la semana 1. */
export function launchWeekNumber(monday: string, firstLaunchMonday: string) {
  const diff = Math.round((Date.parse(`${monday}T12:00:00Z`) - Date.parse(`${firstLaunchMonday}T12:00:00Z`)) / (7 * DAY_MS))
  return Math.max(1, diff + 1)
}
