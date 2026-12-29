import { computed, watch, ref } from 'vue'
import type { SaasListItem, SaasListState } from '~/modules/ranking/types'
import { getCategoryDisplayName } from '~/utils/categories'

const parseRevenue = (value?: string | null, _fallbackMrr?: number | null) => {
  if (!value) return 0
  const amount = Number.parseFloat(value.replace(/[^0-9.]/g, ''))
  const multiplier = value.includes('M') ? 1_000_000 : value.includes('K') ? 1_000 : 1
  return (amount * multiplier) || 0
}

const compareByRevenue = (a: SaasListItem, b: SaasListItem) => {
  const revenueDiff = parseRevenue(b.revenue, b.mrr) - parseRevenue(a.revenue, a.mrr)
  if (revenueDiff !== 0) return revenueDiff
  const providerDiff = Number(Boolean(b.provider)) - Number(Boolean(a.provider))
  if (providerDiff !== 0) return providerDiff
  return (b.views ?? 0) - (a.views ?? 0) || a.id.localeCompare(b.id)
}

type SaasListScope = 'home' | 'ranking' | 'catalog' | 'recommendations'
type RankingPhase = 'revenue' | 'views'

const PAGE_SIZE = 10
// Ranking se pide en bloques pequeños para que el prefetch no descargue de más.
const RANKING_PAGE_SIZE = 5
// Cabeceras con el cursor que fija el servidor (ver list.get.ts).
const RANKING_PHASE_HEADER = 'x-ranking-phase'
const RANKING_NEXT_OFFSET_HEADER = 'x-ranking-next-offset'
const RANKING_EXHAUSTED_HEADER = 'x-ranking-exhausted'
// 160 startups visibles hoy: 200 muestra todas. El coste en consultas depende de los bloques, no del tope.
const MAX_RANKING_ITEMS: Record<SaasListScope, number> = {
  home: 30,
  ranking: 200,
  catalog: 200,
  recommendations: 24,
}

const listRequests: Record<SaasListScope, { key: string; endpoint: string }> = {
  home: { key: 'facto-saas-home-data', endpoint: '/api/ranking/list?scope=home&rankingLimit=10&rankingOffset=0' },
  ranking: { key: 'facto-saas-ranking-data', endpoint: `/api/ranking/list?scope=ranking&limit=${RANKING_PAGE_SIZE}&phase=revenue&offset=0&excludeIncognito=true` },
  catalog: { key: 'facto-saas-catalog-data', endpoint: '/api/ranking/list?limit=200' },
  recommendations: { key: 'facto-saas-recommendations-data', endpoint: '/api/ranking/list?limit=24' },
}

export function useSaasList(options: { server?: boolean; scope?: SaasListScope } = {}) {
  const { locale } = useI18n()
  const { key, endpoint } = listRequests[options.scope ?? 'catalog']
  const state = useState<SaasListState>(key, () => ({
    items: [],
    loading: true,
    error: null,
    rankingLoaded: 0,
    rankingExhausted: false,
    rankingPhase: 'revenue',
    rankingNextOffset: 0,
  }))
  const loadingMore = ref(false)
  const loadMoreFailed = ref(false)

  function appendItems(nextItems: SaasListItem[]) {
    const existingIds = new Set(state.value.items.map(item => item.id))
    state.value.items.push(...nextItems.filter(item => !existingIds.has(item.id)))
  }

  // Aplica el cursor de /ranking. Si el servidor no avanza (o no envía cabeceras), se marca como agotado para no entrar en bucle.
  function applyRankingCursor(headers: Headers, requested: { phase: RankingPhase; offset: number }) {
    const phase: RankingPhase = headers.get(RANKING_PHASE_HEADER) === 'views' ? 'views' : 'revenue'
    const next = Number(headers.get(RANKING_NEXT_OFFSET_HEADER))
    const hasNext = headers.get(RANKING_NEXT_OFFSET_HEADER) !== null && Number.isFinite(next)
    const advanced = hasNext && (phase !== requested.phase || next > requested.offset)

    state.value.rankingPhase = phase
    state.value.rankingNextOffset = hasNext ? next : requested.offset
    state.value.rankingExhausted = headers.get(RANKING_EXHAUSTED_HEADER) === 'true' || !advanced
  }

  const { data, pending, error, refresh } = useLazyFetch<SaasListItem[]>(endpoint, {
    key,
    server: options.server !== false,
    immediate: options.server !== false,
    default: () => [],
    // Varias instancias comparten la misma key: si ya hay una petición en curso, se reutiliza en vez de cancelarla y repetirla.
    dedupe: 'defer',
    getCachedData: (key, nuxtApp) => {
      const cached = nuxtApp.payload.data[key] ?? nuxtApp.static.data[key]
      return Array.isArray(cached) && cached.length === 0 ? undefined : cached
    },
    onResponse({ response }) {
      // Solo la primera página (offset 0) fija el cursor; refrescos posteriores no reinician el offset.
      if ((options.scope ?? 'catalog') === 'ranking' && response && state.value.items.length === 0) {
        applyRankingCursor(response.headers, { phase: 'revenue', offset: 0 })
      }
    },
  })

  // En SSR solo los watchers 'sync' reaccionan cuando llega la respuesta de useLazyFetch; con flush por defecto no se re-ejecutan y state.items queda vacío.
  watch(data, (items) => {
    if (items && state.value.items.length === 0) {
      state.value.items = items
      const scope = options.scope ?? 'catalog'
      if (scope === 'ranking') {
        // El cursor llega en las cabeceras de la primera respuesta; SSR lo serializa en el payload.
        // Sin cabeceras, rankingNextOffset se queda en 0: se re-pide un bloque ya cargado y se deduplica por id (sin huecos).
        return
      }
      state.value.rankingLoaded = scope === 'home'
        ? Math.min(PAGE_SIZE, MAX_RANKING_ITEMS[scope])
        : items.length
      state.value.rankingExhausted = false
    }
  }, { immediate: true, flush: 'sync' })

  watch(error, (value) => {
    state.value.error = value instanceof Error ? value.message : value ? String(value) : null
  }, { immediate: true, flush: 'sync' })

  const sourceItems = computed(() => state.value.items)

  const localizedItems = computed(() => {
    return sourceItems.value.map(item => ({
      ...item,
      category: getCategoryDisplayName(item.categorySlug, item.category, locale.value)
    }))
  })

  async function fetchAll(force = false) {
    if (!force && sourceItems.value.length > 0) return
    state.value.error = null
    try {
      await refresh()
    } catch (e: unknown) {
      state.value.error = e instanceof Error ? e.message : 'Error cargando el ranking'
    }
  }

  // Devuelve true si la petición se completó (aunque el bloque venga sin filas visibles: el cursor ya avanzó).
  async function loadMoreRanking(): Promise<boolean> {
    const scope = options.scope ?? 'catalog'
    const maxItems = MAX_RANKING_ITEMS[scope]
    const reachedCap = scope === 'ranking'
      ? state.value.items.length >= maxItems
      : state.value.rankingLoaded >= maxItems
    if (scope === 'catalog' || scope === 'recommendations' || loadingMore.value || state.value.rankingExhausted || reachedCap) return false

    loadingMore.value = true
    try {
      if (scope === 'ranking') {
        const phase = state.value.rankingPhase
        const offset = state.value.rankingNextOffset
        const response = await $fetch.raw<SaasListItem[]>(`/api/ranking/list?scope=ranking&limit=${RANKING_PAGE_SIZE}&phase=${phase}&offset=${offset}&excludeIncognito=true`)
        appendItems(response._data ?? [])
        applyRankingCursor(response.headers, { phase, offset })
        loadMoreFailed.value = false
        return true
      }

      const offset = state.value.rankingLoaded
      const amount = Math.min(PAGE_SIZE, maxItems - offset)
      const nextItems = await $fetch<SaasListItem[]>(`/api/ranking/list?scope=home&rankingOnly=true&rankingLimit=${amount}&rankingOffset=${offset}`)
      appendItems(nextItems)
      state.value.rankingLoaded = Math.min(maxItems, offset + nextItems.length)
      state.value.rankingExhausted = nextItems.length < amount
      return nextItems.length > 0
    } catch (e: unknown) {
      console.error('[ranking] Error cargando un bloque', e)
      state.value.error = e instanceof Error ? e.message : 'Error cargando el ranking'
      // Con filas visibles la lista no se oculta: se ofrece reintentar desde el mismo cursor.
      if (scope === 'ranking' && state.value.items.length > 0) loadMoreFailed.value = true
      return false
    } finally {
      loadingMore.value = false
    }
  }

  async function retryLoadMore(): Promise<boolean> {
    state.value.error = null
    loadMoreFailed.value = false
    return loadMoreRanking()
  }

  const rankingItems = computed(() => {
    const scope = options.scope ?? 'catalog'
    // /ranking llega ya ordenado por el servidor (dinero primero): no se reordena en cliente.
    if (scope === 'ranking') return localizedItems.value.filter(item => !item.isIncognito)

    const sorted = [...localizedItems.value]
      .filter(item => !item.isIncognito && (scope === 'catalog' || scope === 'recommendations' || parseRevenue(item.revenue, item.mrr) > 0))
      .sort((a, b) => {
        if (a.mrr === null && b.mrr === null) return (b.views ?? 0) - (a.views ?? 0) || a.id.localeCompare(b.id)
        if (a.mrr === null) return 1
        if (b.mrr === null) return -1
        return compareByRevenue(a, b)
      })
    return scope === 'home' ? sorted.slice(0, state.value.rankingLoaded) : sorted
  })

  const recentItems = computed(() =>
    [...localizedItems.value]
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, 6)
  )

  const bestItems = computed(() => {
    const withMrr = localizedItems.value.filter((i) => i.mrr !== null)
    if (withMrr.length >= 3) {
      return withMrr.sort((a, b) => {
        return compareByRevenue(a, b)
      }).slice(0, 6)
    }
    return [...localizedItems.value]
      .sort((a, b) => b.views - a.views)
      .slice(0, 6)
  })

  return {
    items: localizedItems,
    loading: computed(() => pending.value),
    error: computed(() => state.value.error),
    rankingItems,
    recentItems,
    bestItems,
    fetchAll,
    loadMoreRanking,
    retryLoadMore,
    loadMoreFailed: computed(() => loadMoreFailed.value),
    loadingMore,
    hasMoreRanking: computed(() => {
      const scope = options.scope ?? 'catalog'
      if (scope === 'ranking') return !state.value.rankingExhausted && state.value.items.length < MAX_RANKING_ITEMS.ranking
      return !state.value.rankingExhausted && state.value.rankingLoaded < MAX_RANKING_ITEMS[scope]
    }),
  }
}
