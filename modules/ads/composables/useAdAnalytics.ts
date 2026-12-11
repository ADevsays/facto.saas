import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import {
  AD_ANALYTICS_EVENTS,
  type AdModalCloseMethod,
  type AdModalElement,
  type AdModalSource,
  type AdModalType,
  type AdPlacement
} from '../const/analytics'
import {
  IMPRESSION_MIN_RATIO,
  IMPRESSION_MIN_VISIBLE_MS,
  MODAL_INPUT_DEBOUNCE_MS,
  buildImpressionKey,
  createAdModalSession,
  createImpressionDedupe,
  createTrailingBuffer,
  isDebouncedModalElement,
  normalizeAdModalSource,
  normalizeCloseMethod,
  type AdImpressionSnapshot
} from '../utils/ad-analytics'

export type { AdImpressionSnapshot } from '../utils/ad-analytics'

interface PosthogLike {
  capture: (event: string, properties?: Record<string, unknown>) => unknown
}

// Estado de modulo: el cliente de PostHog es un singleton y la sesion de modal
// es unica (solo puede haber un modal de anuncios abierto a la vez).
let posthogClient: PosthogLike | null = null
let routeHooksReady = false
const impressions = createImpressionDedupe()
const modalSession = createAdModalSession()

function capture(event: string, properties: Record<string, unknown> = {}): void {
  if (!posthogClient) return
  try {
    posthogClient.capture(event, properties)
  } catch {
    // La analitica nunca debe romper la interfaz de anuncios.
  }
}

const modalInputBuffer = createTrailingBuffer<Record<string, unknown>>(MODAL_INPUT_DEBOUNCE_MS, (properties) =>
  capture(AD_ANALYTICS_EVENTS.modalInteraction, properties)
)

function endModal(method: AdModalCloseMethod, bidValue: number | null = null): void {
  modalInputBuffer.flush()
  const payload = modalSession.end(method, Date.now(), { bidValue })
  if (payload) capture(AD_ANALYTICS_EVENTS.modalClosed, payload)
}

/** Resuelve el cliente una sola vez (solo en navegador) y registra los hooks de ruta. */
function ensureSetup(): void {
  if (!import.meta.client) return
  try {
    const nuxtApp = useNuxtApp()
    if (!posthogClient) posthogClient = (nuxtApp.$posthog as PosthogLike | undefined) ?? null
    if (!routeHooksReady && nuxtApp.$router) {
      routeHooksReady = true
      nuxtApp.$router.beforeEach(() => {
        endModal('route_change')
      })
      nuxtApp.$router.afterEach(() => {
        impressions.reset()
      })
    }
  } catch {
    // Sin contexto de Nuxt no hay nada que registrar.
  }
}

export function useAdAnalytics() {
  ensureSetup()

  return {
    trackAdClick(input: { placement: AdPlacement; slotPosition: number; adId?: string | null }) {
      capture(AD_ANALYTICS_EVENTS.click, {
        slot_position: input.slotPosition,
        placement: input.placement,
        ad_id: input.adId ?? undefined
      })
    },

    trackAvailableSlotClick(input: { placement: AdPlacement; slotPosition: number; price?: number | null }) {
      capture(AD_ANALYTICS_EVENTS.availableSlotClick, {
        slot_position: input.slotPosition,
        placement: input.placement,
        price: input.price ?? undefined
      })
    },

    trackCtaClick(input: { placement: AdPlacement }) {
      capture(AD_ANALYTICS_EVENTS.ctaClick, { placement: input.placement })
    },

    startModalSession(input: {
      modal: AdModalType
      source: AdModalSource
      slotPosition?: number | null
      price?: number | null
      isOutbid?: boolean
    }) {
      const now = Date.now()
      modalSession.start({ ...input, openedAt: now })
      if (input.modal === 'bid') {
        capture(AD_ANALYTICS_EVENTS.bidModalOpened, {
          slot_position: input.slotPosition ?? undefined,
          source: input.source,
          price: input.price ?? undefined,
          is_outbid: Boolean(input.isOutbid)
        })
      } else {
        capture(AD_ANALYTICS_EVENTS.auctionModalOpened, { source: input.source })
      }
    },

    recordModalInteraction(
      element: AdModalElement,
      extra: { slotPosition?: number | null; bidValue?: number | null } = {}
    ) {
      const result = modalSession.recordInteraction(element, extra, Date.now())
      if (!result || !result.emit) return
      if (isDebouncedModalElement(element)) {
        modalInputBuffer.push(result.payload)
      } else {
        capture(AD_ANALYTICS_EVENTS.modalInteraction, result.payload)
      }
    },

    endModalSession(method: AdModalCloseMethod, bidValue: number | null = null) {
      endModal(method, bidValue)
    },

    trackCheckoutStarted(input: { slotPosition: number; bidAmount: number }) {
      const context = modalSession.getContext(Date.now())
      capture(AD_ANALYTICS_EVENTS.checkoutStarted, {
        slot_position: input.slotPosition,
        bid_amount: input.bidAmount,
        source: context.source ?? undefined,
        elapsed_ms: context.elapsedMs
      })
    },

    trackCheckoutFailed(input: { slotPosition: number; reason: string }) {
      capture(AD_ANALYTICS_EVENTS.checkoutFailed, {
        slot_position: input.slotPosition,
        reason: input.reason
      })
    },

    trackSetupCompleted(input: { slotPosition: number; hasImage: boolean }) {
      capture(AD_ANALYTICS_EVENTS.setupCompleted, {
        slot_position: input.slotPosition,
        has_image: input.hasImage
      })
    },

    trackFreeModalOpened(source: AdModalSource) {
      capture(AD_ANALYTICS_EVENTS.freeModalOpened, { source })
    },

    trackFreeCheckoutStarted(source: AdModalSource) {
      capture(AD_ANALYTICS_EVENTS.freeCheckoutStarted, { source })
    },

    trackPreferenceToggled(hidden: boolean) {
      capture(AD_ANALYTICS_EVENTS.preferenceToggled, { hidden })
    }
  }
}

export interface AdImpressionOptions {
  target: Ref<HTMLElement | null>
  /** Devuelve null cuando la tarjeta no debe contar impresiones (sin placement). */
  snapshot: () => AdImpressionSnapshot | null
  /** Falso cuando la cara de la tarjeta esta oculta por el giro de la banda. */
  faceVisible?: () => boolean
}

/**
 * Cuenta una impresion cuando la tarjeta es >=50 % visible durante >=1 s.
 * Solo observa en cliente tras montar: no provoca renders ni peticiones.
 */
export function useAdImpression(options: AdImpressionOptions): void {
  ensureSetup()
  if (!import.meta.client) return

  const inView = ref(false)
  let observer: IntersectionObserver | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  const shouldCount = () => inView.value && (options.faceVisible?.() ?? true) && options.snapshot() !== null

  watch(shouldCount, (active) => {
    clearTimeout(timer)
    if (!active) return
    timer = setTimeout(() => {
      const snapshot = options.snapshot()
      if (!snapshot) return
      if (!impressions.claim(buildImpressionKey(snapshot))) return
      capture(AD_ANALYTICS_EVENTS.impression, {
        slot_position: snapshot.slotPosition,
        placement: snapshot.placement,
        state: snapshot.state,
        ad_id: snapshot.state === 'occupied' ? snapshot.adId ?? undefined : undefined,
        price: snapshot.price ?? undefined
      })
    }, IMPRESSION_MIN_VISIBLE_MS)
  })

  onMounted(() => {
    const el = options.target.value
    if (!el || typeof IntersectionObserver === 'undefined') return
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1]
        inView.value = (entry?.intersectionRatio ?? 0) >= IMPRESSION_MIN_RATIO
      },
      { threshold: IMPRESSION_MIN_RATIO }
    )
    observer.observe(el)
  })

  onBeforeUnmount(() => {
    observer?.disconnect()
    observer = null
    clearTimeout(timer)
  })
}

