import { safePublicHttpsUrl } from '../../../utils/safeUrl'

/**
 * Props de la island OG de Facto Hunt (`components/OgImage/HuntLaunch.vue`).
 *
 * Regla del spec: la island recibe solo props JSON serializables y estables, y
 * los opcionales nulos no se envían. Nunca debe producir NaN ni cadenas vacías:
 * un contador ausente pasa a 0 y un opcional ausente se omite.
 */
export type HuntOgPeriod = 'day' | 'week'

export interface HuntOgRawInput {
  name?: unknown
  tagline?: unknown
  logoUrl?: unknown
  websiteUrl?: unknown
  votes?: unknown
  position?: unknown
  period?: unknown
  ratingAverage?: unknown
  ratingCount?: unknown
  screenshotUrl?: unknown
}

export interface HuntOgProps {
  name: string
  initial: string
  votes: number
  logoUrl?: string
  tagline?: string
  position?: number
  period?: HuntOgPeriod
  ratingAverage?: string
  ratingCount?: number
  screenshotUrl?: string
}

const FAVICON_SERVICES = /(?:google\.com\/s2\/favicons|gstatic\.com\/faviconV2|icons\.duckduckgo\.com\/ip3\/|icon\.horse\/icon\/)/i

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string' && typeof value !== 'number') return ''
  const text = String(value).replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null
  const n = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '.'))
  return Number.isFinite(n) ? n : null
}

/** Contador entero >= 0; ausente, negativo o no numérico -> 0. */
export function normalizeHuntOgCount(value: unknown): number {
  const n = finiteNumber(value)
  return n !== null && n > 0 ? Math.floor(n) : 0
}

/** Solo https con dominio público: Satori descarga estas URL en el servidor, así que se rechazan IPs y hosts internos. */
function httpUrl(value: unknown): string {
  return safePublicHttpsUrl(value) ?? ''
}

/**
 * Misma prioridad que `SaasLogo`: logo guardado, favicon de Google del dominio y,
 * si no hay ninguno, cadena vacía (la island pinta la inicial).
 * Los `.ico` y los servicios de favicon guardados se sustituyen por el favicon PNG de Google (Satori no pinta .ico).
 */
export function resolveHuntOgLogoUrl(logoUrl?: unknown, websiteUrl?: unknown): string {
  const raw = httpUrl(logoUrl)
  const clean = raw.toLowerCase().split('?')[0]
  if (raw && !clean.endsWith('.ico') && !FAVICON_SERVICES.test(raw)) return raw
  try {
    const site = typeof websiteUrl === 'string' ? websiteUrl.trim() : ''
    if (!site) return ''
    const domain = new URL(site.startsWith('http') ? site : `https://${site}`).hostname.replace(/^www\./, '')
    if (!domain) return ''
    return `https://t0.gstatic.com/faviconV2?client=SOCIAL&drop_404_icon=true&type=FAVICON&size=128&fallback_opts=TYPE,SIZE&url=https://${domain}`
  } catch {
    return ''
  }
}

/** Normaliza los datos de una entrada de Hunt a props estables para la island OG. */
export function normalizeHuntOgProps(raw: HuntOgRawInput | null | undefined): HuntOgProps {
  const input = raw || {}
  const name = cleanText(input.name, 48) || 'Startup'
  const props: HuntOgProps = {
    name,
    initial: name.charAt(0).toUpperCase() || 'S',
    votes: normalizeHuntOgCount(input.votes)
  }
  const logoUrl = resolveHuntOgLogoUrl(input.logoUrl, input.websiteUrl)
  if (logoUrl) props.logoUrl = logoUrl
  const tagline = cleanText(input.tagline, 140)
  if (tagline) props.tagline = tagline
  const position = normalizeHuntOgCount(input.position)
  if (position > 0) {
    props.position = position
    props.period = input.period === 'week' ? 'week' : 'day'
  }
  const ratingCount = normalizeHuntOgCount(input.ratingCount)
  const ratingAverage = finiteNumber(input.ratingAverage)
  if (ratingCount > 0 && ratingAverage !== null && ratingAverage > 0) {
    props.ratingAverage = Math.min(5, ratingAverage).toFixed(1)
    props.ratingCount = ratingCount
  }
  const screenshotUrl = httpUrl(input.screenshotUrl)
  if (screenshotUrl) props.screenshotUrl = screenshotUrl
  return props
}
