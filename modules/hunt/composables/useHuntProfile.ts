import type { MaybeRefOrGetter } from 'vue'
import type { HuntEntryDetailResponse } from '../types'

/**
 * Detalle social de Hunt para el perfil (descripción, capturas, calificación, comentarios).
 * Se llama una sola vez por perfil y los datos se pasan a las secciones: así hay una única petición,
 * con clave reactiva y sin bloquear el resto de la ficha. Si falla, solo la sección social muestra reintento.
 */
export function useHuntProfile(slug: MaybeRefOrGetter<string>) {
  const current = computed(() => toValue(slug))
  return useLazyFetch<HuntEntryDetailResponse>(() => `/api/hunt/${encodeURIComponent(current.value)}`, {
    key: computed(() => `hunt-profile-${current.value}`),
    watch: [current]
  })
}
