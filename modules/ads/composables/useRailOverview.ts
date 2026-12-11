import type { RailOverview } from '~/modules/ranking/utils/rail-overview'

// Una sola petición compartida por las tarjetas Mundial y Estadísticas (misma key → sin fetch duplicado).
// Lazy: no bloquea el SSR ni toca el ciclo de render de los anuncios.
export function useRailOverview() {
  return useLazyFetch<RailOverview | null>('/api/stats/rail', {
    key: 'facto-rail-overview',
    default: () => null
  })
}
