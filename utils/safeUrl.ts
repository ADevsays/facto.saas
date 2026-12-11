// Valida URLs que vienen de datos de usuario antes de usarlas en href, window.open o en un servidor que las descarga.
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/
const IP_LITERAL = /^[\d.]+$|:|^\[/

/** URL normalizada si es http(s) válida; null en cualquier otro caso (javascript:, data:, vbscript:, file:, caracteres de control...). */
export function safeHttpUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null
  const value = url.trim()
  if (!value || CONTROL_CHARS.test(value)) return null
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.toString()
  } catch {
    return null
  }
}

/** Valor para `:href`. undefined si no es segura: el enlace no debe renderizarse. */
export function safeHref(url: unknown): string | undefined {
  return safeHttpUrl(url) ?? undefined
}

/**
 * Para URLs que el servidor descarga (logos e imágenes de OG): solo https con dominio público.
 * Rechaza IP literales (incluidas 127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, ::1), localhost, .local e .internal.
 */
export function safePublicHttpsUrl(url: unknown): string | null {
  const safe = safeHttpUrl(url)
  if (!safe) return null
  const parsed = new URL(safe)
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (!host.includes('.') || IP_LITERAL.test(host)) return null
  if (host === 'localhost' || /\.(localhost|local|internal)$/.test(host)) return null
  return safe
}
