import * as cheerio from 'cheerio'
import { isIP } from 'node:net'
import { lookup } from 'node:dns/promises'
import { isBlockedHostname, isBlockedIpAddress } from '../../utils/submission'

const TIMEOUT_MS = 5000
const MAX_BODY_BYTES = 1024 * 1024
const MAX_REDIRECTS = 3
const ALLOWED_PORTS = new Set([80, 443])

/** Lanza error si la URL no es http(s) pública en puerto 80/443 (valida todas las IPs resueltas). */
async function assertPublicHttpTarget(target: URL): Promise<void> {
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new Error('Protocolo no permitido')
  }
  if (target.username || target.password) {
    throw new Error('URL con credenciales no permitida')
  }
  const port = target.port ? Number(target.port) : (target.protocol === 'https:' ? 443 : 80)
  if (!ALLOWED_PORTS.has(port)) {
    throw new Error('Puerto no permitido')
  }

  const host = target.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host)) {
    if (isBlockedIpAddress(host)) throw new Error('Dirección no permitida')
    return
  }
  if (isBlockedHostname(host)) {
    throw new Error('Host no permitido')
  }

  const records = await lookup(host, { all: true, verbatim: true })
  if (records.length === 0 || records.some(record => isBlockedIpAddress(record.address))) {
    throw new Error('El host resuelve a una dirección no permitida')
  }
}

/** Sigue redirecciones a mano, revalidando cada salto. Devuelve null si hay demasiados saltos. */
async function fetchWithSafeRedirects(url: string, signal: AbortSignal): Promise<Response | null> {
  let target = new URL(url)

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHttpTarget(target)

    const res = await fetch(target, {
      signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es,en;q=0.9',
        'Cache-Control': 'no-cache',
      },
      redirect: 'manual',
    })

    const location = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel().catch(() => {})
      target = new URL(location, target)
      continue
    }
    return res
  }

  return null
}

/** Lee el cuerpo como mucho hasta MAX_BODY_BYTES. */
async function readBodyLimited(res: Response): Promise<string> {
  if (!res.body) return ''
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  while (total < MAX_BODY_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    const remaining = MAX_BODY_BYTES - total
    const piece = value.byteLength > remaining ? value.subarray(0, remaining) : value
    chunks.push(piece)
    total += piece.byteLength
  }

  await reader.cancel().catch(() => {})
  return new TextDecoder().decode(Buffer.concat(chunks))
}

export async function fetchWebsiteMetaDescription(url: string): Promise<string | null> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const res = await fetchWithSafeRedirects(url, controller.signal)
    if (!res || !res.ok) return null

    const contentType = res.headers.get('content-type') || ''
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) return null

    const html = await readBodyLimited(res)
    const $ = cheerio.load(html)

    // Using case-insensitive attribute selectors 'i' which cheerio supports
    const description = $('meta[name="description" i]').attr('content')?.trim()
      || $('meta[property="og:description" i]').attr('content')?.trim()
      || $('meta[name="twitter:description" i]').attr('content')?.trim()
      || $('meta[itemprop="description" i]').attr('content')?.trim()

    if (description && description.length > 5) {
      return description.substring(0, 500)
    }
  } catch (e) {
    console.error('[Publish] Meta description fetch failed:', e)
  } finally {
    clearTimeout(timeoutId)
  }
  return null
}
