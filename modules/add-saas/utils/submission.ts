export type ProviderSelection = 'stripe' | 'mercadopago' | 'whop' | 'conekta' | 'epayco' | 'polar' | 'dodo' | 'paddle' | 'revenuecat' | 'none'

export interface ProviderCredentials {
  rawApiKey: string
  companyId: string
  stripeProductId: string
  stripeProducts: { id: string, name: string }[]
}

export function resetProviderCredentials(_previous: ProviderSelection, _next: ProviderSelection): ProviderCredentials {
  return {
    rawApiKey: '',
    companyId: '',
    stripeProductId: '',
    stripeProducts: []
  }
}

export function normalizeCategorySlugs(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('At least one category is required')
  }

  const slugs = value.map(slug => typeof slug === 'string' ? slug.trim() : '')
  if (slugs.some(slug => !slug)) {
    throw new Error('Category slugs must not be empty')
  }

  if (new Set(slugs).size !== slugs.length) {
    throw new Error('Category slugs must not contain duplicates')
  }

  return slugs
}

export function findMissingCategorySlugs(requestedSlugs: string[], matchedCategories: { slug: string }[]): string[] {
  const foundSlugs = new Set(matchedCategories.map(category => category.slug))
  return requestedSlugs.filter(slug => !foundSlugs.has(slug))
}

const BLOCKED_HOSTNAME_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.home.arpa']

function parseIPv4(host: string): number[] | null {
  const parts = host.split('.')
  if (parts.length !== 4) return null
  const nums = parts.map(part => (/^\d{1,3}$/.test(part) ? Number(part) : NaN))
  return nums.every(n => n >= 0 && n <= 255) ? nums : null
}

function isPrivateIPv4(octets: number[]): boolean {
  const [a, b, c] = octets
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 0 && (c === 0 || c === 2))
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
    || (a === 203 && b === 0 && c === 113)
}

function expandIPv6(address: string): number[] | null {
  let text = address.toLowerCase()
  const dotted = text.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/)
  if (dotted) {
    const v4 = parseIPv4(dotted[2])
    if (!v4) return null
    text = `${dotted[1]}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`
  }
  const halves = text.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  let groups: string[] = head
  if (halves.length === 2) {
    const fill = 8 - head.length - tail.length
    if (fill < 1) return null
    groups = [...head, ...Array(fill).fill('0'), ...tail]
  }
  if (groups.length !== 8 || !groups.every(g => /^[0-9a-f]{1,4}$/.test(g))) return null
  return groups.map(g => parseInt(g, 16))
}

function isPrivateIPv6(g: number[]): boolean {
  const zeroPrefix = g.slice(0, 5).every(x => x === 0)
  if (zeroPrefix && g[5] === 0) return true // ::, ::1 y formato antiguo ::a.b.c.d
  if (zeroPrefix && g[5] === 0xffff) {
    return isPrivateIPv4([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255]) // ::ffff:a.b.c.d
  }
  if (g[0] === 0x64 && g[1] === 0xff9b) return true // NAT64 bloqueado por precaución
  if ((g[0] & 0xfe00) === 0xfc00) return true // fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return true // fe80::/10
  if ((g[0] & 0xff00) === 0xff00) return true // ff00::/8
  return false
}

/** Devuelve true si la IP (v4 o v6, sin corchetes) no es pública o no se puede interpretar. */
export function isBlockedIpAddress(address: string): boolean {
  const host = address.replace(/^\[|\]$/g, '')
  const v4 = parseIPv4(host)
  if (v4) return isPrivateIPv4(v4)
  if (host.includes(':')) {
    const groups = expandIPv6(host)
    return !groups || isPrivateIPv6(groups)
  }
  return true
}

/** Rechaza localhost, nombres internos, etiquetas sueltas y IPs no públicas (validación sincrona, sin DNS). */
export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  if (!host) return true
  if (host.includes(':') || parseIPv4(host)) return isBlockedIpAddress(host)
  if (host === 'localhost' || BLOCKED_HOSTNAME_SUFFIXES.some(suffix => host.endsWith(suffix))) return true
  return !host.includes('.')
}

export function normalizeWebsiteUrl(value: string | undefined | null): string | null {
  const input = value?.trim()
  if (!input) return null

  const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`)
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Website URL must use http or https')
  }
  if (isBlockedHostname(url.hostname)) {
    throw new Error('La URL del sitio debe apuntar a un host público')
  }

  url.hash = ''
  if (url.pathname === '/') url.pathname = ''
  return url.toString().replace(/\/$/, '')
}

export class SingleFlight<T> {
  private running: Promise<T> | null = null

  run(work: () => Promise<T>): Promise<T> {
    if (this.running) return this.running

    this.running = Promise.resolve()
      .then(work)
      .finally(() => {
        this.running = null
      })

    return this.running
  }
}
