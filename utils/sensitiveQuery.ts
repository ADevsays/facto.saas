// Parámetros de setup de anuncios: no deben quedar en la URL que PostHog captura ni en la barra del navegador.
export const SENSITIVE_QUERY_KEYS = ['token', 'ad_setup', 'slot'] as const

/** Quita los parámetros sensibles de una URL absoluta. */
export function stripSensitiveParams(href: string): string {
  const url = new URL(href)
  for (const key of SENSITIVE_QUERY_KEYS) url.searchParams.delete(key)
  return url.toString()
}

/**
 * Limpia la barra de direcciones. Conserva history.state para no romper la navegación de vue-router.
 * No usa router.replace: los componentes siguen leyendo route.query al abrir el modal de setup.
 */
export function stripSensitiveQueryFromUrl(): void {
  if (typeof window === 'undefined') return
  const current = new URL(window.location.href)
  if (!SENSITIVE_QUERY_KEYS.some(key => current.searchParams.has(key))) return
  window.history.replaceState(window.history.state, '', stripSensitiveParams(current.toString()))
}

/** Slot de anuncio entero entre 1 y 12. Cualquier otro valor se ignora (undefined). */
export function parseAdSlotParam(value: unknown): number | undefined {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string' || !/^\d{1,2}$/.test(raw)) return undefined
  const slot = Number(raw)
  return slot >= 1 && slot <= 12 ? slot : undefined
}
