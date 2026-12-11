// Paginación de la API de Mercado Pago sin pérdida silenciosa de datos.
// Cualquier página fallida o incoherente lanza error: nunca devuelve una lista parcial o vacía.
export const MP_PAGE_LIMIT = 100
export const MP_MAX_RESULTS = 10000

export class MercadoPagoApiError extends Error {
  readonly status: number | null

  constructor(status: number | null, message: string) {
    super(message)
    this.name = 'MercadoPagoApiError'
    this.status = status
  }
}

export interface MpPage {
  results?: unknown
  paging?: { total?: unknown }
}

export async function collectMercadoPagoPages<T = any>(
  fetchPage: (offset: number, limit: number) => Promise<MpPage>
): Promise<T[]> {
  const all: T[] = []
  let offset = 0

  for (;;) {
    const page = await fetchPage(offset, MP_PAGE_LIMIT)
    if (!page || !Array.isArray(page.results)) {
      throw new MercadoPagoApiError(null, 'Mercado Pago devolvió una página inválida')
    }

    const results = page.results as T[]
    all.push(...results)

    const total = typeof page.paging?.total === 'number' ? page.paging.total : null
    const consumed = offset + results.length
    const hasMore = total !== null ? consumed < total : results.length === MP_PAGE_LIMIT
    if (!hasMore) break

    // Hay más datos según el total pero la página llegó vacía: resultado incompleto, no válido.
    if (results.length === 0) {
      throw new MercadoPagoApiError(null, 'Mercado Pago devolvió una página vacía antes del total indicado')
    }
    if (consumed >= MP_MAX_RESULTS) {
      throw new MercadoPagoApiError(null, 'Mercado Pago: el conjunto supera el límite de seguridad')
    }
    offset = consumed
  }

  return all
}

/** 401/403 invalidan la clave; cualquier otro fallo (429, 5xx, red, página incompleta) es temporal. */
export function classifyMercadoPagoError(error: unknown): 'invalid_key' | 'api_error' {
  const status = (error as { response?: { status?: number }; status?: number })?.response?.status
    ?? (error as { status?: number })?.status
    ?? null
  return status === 401 || status === 403 ? 'invalid_key' : 'api_error'
}
