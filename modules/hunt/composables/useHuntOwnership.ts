import { onMounted } from 'vue'
import { useFounderSession } from '~/composables/useFounderSession'

// Petición de sesión compartida por todas las instancias de la carga: solo una llamada en vuelo a /api/founder/session.
let sessionRequest: Promise<void> | null = null

/** Indica si el visitante es dueño de una startup (por id o slug). Reactivo en plantillas. */
export function useHuntOwnership() {
  const { isAuthenticated, checkSession, isOwnerOf } = useFounderSession()

  onMounted(() => {
    if (isAuthenticated.value || sessionRequest) return
    sessionRequest = checkSession().finally(() => {
      sessionRequest = null
    })
  })

  const isOwn = (idOrSlug?: string | null) => {
    if (!idOrSlug) return false
    return isOwnerOf(null, idOrSlug)
  }

  return { isOwn }
}
