import type { MaybeRefOrGetter } from 'vue'
import { useSaasList } from '~/composables/useSaasList'
import { MORE_STARTUPS_FOOTER_COUNT, MORE_STARTUPS_RAIL_COUNT, pickMoreStartups, type MoreStartupItem } from '~/modules/hunt/utils/more-startups'

// Reserva compartida por TODA la sesión del navegador: la tarjeta lateral y el pie de la ficha usan los mismos datos
// con UNA sola petición (a un endpoint que el CDN cachea), y navegar entre fichas no vuelve a pedirla durante 10 min.
// Solo se toca desde onMounted (navegador): nunca se comparte estado entre peticiones del servidor.
const POOL_TTL_MS = 10 * 60_000
const EMPTY_TTL_MS = 60_000
// 10 (columna) + 3 (pie) + la startup actual: por debajo de esto el ranking de Hunt se completa con el catálogo.
const MIN_POOL_SIZE = MORE_STARTUPS_RAIL_COUNT + MORE_STARTUPS_FOOTER_COUNT + 1
let shared: { at: number; items: MoreStartupItem[] } | null = null
let sharedLoad: Promise<MoreStartupItem[]> | null = null

/**
 * Datos de "Mira más startups": `rail` (10, columna derecha) y `footer` (3 distintas de esas 10, pie de la ficha).
 * Salen de la reserva del ranking de Hunt (`/api/hunt/next`, igual para todos y cacheada). La elección con azar se hace aquí,
 * con una semilla estable (startup + día): no cambia entre recargas ni cuesta peticiones. Si Hunt no está disponible, no hay ranking o tiene menos de 14 startups, se completa con el catálogo publicado (una sola vez por sesión).
 */
export function useMoreStartups(currentSlug: MaybeRefOrGetter<string | null | undefined>, enabled: MaybeRefOrGetter<boolean> = true) {
  const pool = ref<MoreStartupItem[]>([])
  const loaded = ref(false)
  const { items: catalog, fetchAll } = useSaasList({ server: false, scope: 'recommendations' })

  async function fromCatalog(): Promise<MoreStartupItem[]> {
    await fetchAll()
    return catalog.value
      .filter(item => item.slug && !item.isIncognito)
      .map(item => ({ id: item.id, slug: item.slug as string, name: item.name || '', logoUrl: item.logoUrl, websiteUrl: item.websiteUrl, category: item.category, views: item.views }))
  }

  async function loadPool(): Promise<MoreStartupItem[]> {
    const fresh = shared && Date.now() - shared.at < (shared.items.length ? POOL_TTL_MS : EMPTY_TTL_MS)
    if (fresh && shared) return shared.items
    sharedLoad ??= (async () => {
      let items: MoreStartupItem[] = []
      try {
        const response = await $fetch<{ items: MoreStartupItem[] }>('/api/hunt/next')
        items = response.items || []
      } catch { /* Hunt desactivado o sin ranking: se usa el catálogo */ }
      // Con pocas startups en Hunt (o ninguna) no alcanza para 10 + 3 distintas de la actual: se completa con el catálogo publicado.
      if (items.length < MIN_POOL_SIZE) {
        const known = new Set(items.map(item => item.id))
        const extra = await fromCatalog().catch(() => [] as MoreStartupItem[])
        items = [...items, ...extra.filter(item => !known.has(item.id))]
      }
      shared = { at: Date.now(), items }
      return items
    })().finally(() => { sharedLoad = null })
    return sharedLoad
  }

  const picked = computed(() => {
    const slug = toValue(currentSlug)
    if (!slug || !pool.value.length) return { rail: [], footer: [] }
    const current = pool.value.find(item => item.slug === slug)
    const day = new Date().toISOString().slice(0, 10)
    const result = pickMoreStartups(pool.value, current?.id ?? '', `${slug}:${day}`)
    return { rail: result.rail.filter(item => item.slug !== slug), footer: result.footer.filter(item => item.slug !== slug) }
  })

  async function ensureLoaded() {
    if (loaded.value || !toValue(currentSlug) || !toValue(enabled)) return
    pool.value = await loadPool()
    loaded.value = true
  }
  onMounted(ensureLoaded)
  watch(() => toValue(enabled), (value) => { if (value) ensureLoaded() })
  return { rail: computed(() => picked.value.rail), footer: computed(() => picked.value.footer), loaded }
}
