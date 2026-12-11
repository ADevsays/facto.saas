import { useFounderSession } from '~/composables/useFounderSession'
import { useLoginModal } from '~/composables/useLoginModal'

/**
 * Votar no requiere cuenta; calificar y comentar sí. Abre el login OTP existente y, al autenticarse,
 * continúa la acción pendiente sin perder el texto escrito (el compositor sigue montado).
 */
export function useHuntAuthGate(copy: () => { title?: string; description?: string }) {
  const { isAuthenticated, checkSession } = useFounderSession()
  // El perfil público no consulta la sesión por su cuenta: sin esto un fundador con sesión válida veía el login.
  onMounted(() => { if (!isAuthenticated.value) void checkSession() })
  const { open } = useLoginModal()
  let closedAt = 0
  let open_ = false

  /** true si ya hay sesión; si no, abre el login y ejecuta `onAuthenticated` tras verificar el código. */
  function requireAuth(onAuthenticated: () => void | Promise<void>) {
    if (isAuthenticated.value) return true
    if (open_ || Date.now() - closedAt < 800) return false
    open_ = true
    const text = copy()
    open({
      title: text.title,
      description: text.description,
      onSuccess: async () => { await onAuthenticated() },
      onClose: () => { open_ = false; closedAt = Date.now() }
    })
    return false
  }
  return { isAuthenticated, requireAuth }
}
