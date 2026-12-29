import type { Ref } from 'vue'
import { HUNT_VOTE_EVENTS, type HuntVoteSurface } from '../const/analytics'

/**
 * Registra una sola vez por montaje cuando el primer botón de voto dentro de `target` se ve al menos al 50 %.
 * `ready` indica cuándo ya hay botones (listas asíncronas o lazy). Solo en el navegador.
 */
export function useHuntVotePrompt(surface: HuntVoteSurface, target: Ref<HTMLElement | null>, ready: () => boolean = () => true) {
  const { $posthog } = useNuxtApp()
  let observer: IntersectionObserver | null = null
  let fired = false

  function attach() {
    if (fired || observer || !import.meta.client) return
    // Navegadores sin IntersectionObserver: se omite sin error.
    if (typeof IntersectionObserver === 'undefined') return
    const button = target.value?.querySelector('[data-hunt-vote]')
    if (!button || !ready()) return
    observer = new IntersectionObserver((entries) => {
      if (!entries.some(entry => entry.isIntersecting)) return
      fired = true
      observer?.disconnect()
      observer = null
      try {
        $posthog?.capture(HUNT_VOTE_EVENTS.promptViewed, { surface })
      } catch {
        // La analítica nunca debe romper la página.
      }
    }, { threshold: 0.5 })
    observer.observe(button)
  }

  // Espera al DOM actualizado: el botón puede aparecer tras una carga asíncrona.
  watch(() => [target.value, ready()] as const, attach, { flush: 'post', immediate: true })
  onUnmounted(() => {
    observer?.disconnect()
    observer = null
  })
}
