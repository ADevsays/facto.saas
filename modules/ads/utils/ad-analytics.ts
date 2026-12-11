import {
  AD_MODAL_CLOSE_METHODS,
  AD_MODAL_SOURCES,
  type AdModalCloseMethod,
  type AdModalElement,
  type AdModalSource,
  type AdModalType,
  type AdPlacement,
  type AdSlotState
} from '../const/analytics'

export const IMPRESSION_MIN_VISIBLE_MS = 1000
export const IMPRESSION_MIN_RATIO = 0.5
export const MODAL_INPUT_DEBOUNCE_MS = 800

const DEBOUNCED_MODAL_ELEMENTS: ReadonlySet<AdModalElement> = new Set<AdModalElement>([
  'bid_increment',
  'bid_decrement'
])

export function isDebouncedModalElement(element: AdModalElement): boolean {
  return DEBOUNCED_MODAL_ELEMENTS.has(element)
}

export function normalizeAdModalSource(value: unknown, fallback: AdModalSource): AdModalSource {
  return (AD_MODAL_SOURCES as readonly unknown[]).includes(value) ? (value as AdModalSource) : fallback
}

export function normalizeCloseMethod(value: unknown, fallback: AdModalCloseMethod): AdModalCloseMethod {
  return (AD_MODAL_CLOSE_METHODS as readonly unknown[]).includes(value) ? (value as AdModalCloseMethod) : fallback
}

export interface AdImpressionSnapshot {
  placement: AdPlacement
  slotPosition: number
  state: AdSlotState
  adId?: string | null
  price?: number | null
  face?: number
}

export function buildImpressionKey(snapshot: AdImpressionSnapshot): string {
  const occupant = snapshot.state === 'occupied' ? snapshot.adId || 'unknown' : 'available'
  return [snapshot.placement, snapshot.slotPosition, occupant, snapshot.face ?? 0].join(':')
}

export function createImpressionDedupe() {
  const seen = new Set<string>()
  return {
    /** Returns true the first time a key is claimed since the last reset. */
    claim(key: string): boolean {
      if (seen.has(key)) return false
      seen.add(key)
      return true
    },
    reset(): void {
      seen.clear()
    },
    get size(): number {
      return seen.size
    }
  }
}

export interface ModalSessionStart {
  modal: AdModalType
  openedAt: number
  source: AdModalSource
  slotPosition?: number | null
  price?: number | null
  isOutbid?: boolean
}

interface ActiveModalSession {
  modal: AdModalType
  openedAt: number
  source: AdModalSource
  slotPosition: number | null
  price: number | null
  isOutbid: boolean
  bidValue: number | null
  lastElement: AdModalElement | null
  interactionCount: number
  focusTracked: boolean
}

export interface ModalInteractionResult {
  emit: boolean
  payload: Record<string, unknown>
}

export interface ModalClosePayload extends Record<string, unknown> {
  modal: AdModalType
  method: AdModalCloseMethod
  last_element: AdModalElement | null
  interaction_count: number
  time_open_ms: number
  slot_position: number | null
  bid_value: number | null
  source: AdModalSource
  converted: boolean
}

export interface ModalContext {
  modal: AdModalType | null
  source: AdModalSource | null
  slotPosition: number | null
  elapsedMs: number
}

/**
 * Estado de una sola sesion de modal de anuncios (puja o subasta).
 * Logica pura: no conoce PostHog ni Vue; el composable decide que se envia.
 */
export function createAdModalSession() {
  let active: ActiveModalSession | null = null

  function elapsed(now: number): number {
    return active ? Math.max(0, now - active.openedAt) : 0
  }

  return {
    start(input: ModalSessionStart): void {
      active = {
        modal: input.modal,
        openedAt: input.openedAt,
        source: input.source,
        slotPosition: input.slotPosition ?? null,
        price: input.price ?? null,
        isOutbid: Boolean(input.isOutbid),
        bidValue: input.price ?? null,
        lastElement: null,
        interactionCount: 0,
        focusTracked: false
      }
    },

    isActive(): boolean {
      return active !== null
    },

    getContext(now: number): ModalContext {
      return {
        modal: active?.modal ?? null,
        source: active?.source ?? null,
        slotPosition: active?.slotPosition ?? null,
        elapsedMs: elapsed(now)
      }
    },

    /** Cuenta la interaccion siempre; `emit` indica si debe enviarse (el foco del input se envia una vez). */
    recordInteraction(
      element: AdModalElement,
      extra: { slotPosition?: number | null; bidValue?: number | null },
      now: number
    ): ModalInteractionResult | null {
      if (!active) return null
      active.interactionCount += 1
      active.lastElement = element
      if (extra.bidValue != null) active.bidValue = extra.bidValue
      let emit = true
      if (element === 'bid_input_focus') {
        emit = !active.focusTracked
        active.focusTracked = true
      }
      return {
        emit,
        payload: {
          modal: active.modal,
          element,
          slot_position: extra.slotPosition ?? active.slotPosition ?? undefined,
          bid_value: active.bidValue ?? undefined,
          elapsed_ms: elapsed(now)
        }
      }
    },

    /** Cierra la sesion activa. Devuelve null si no habia ninguna. */
    end(method: AdModalCloseMethod, now: number, extra: { bidValue?: number | null } = {}): ModalClosePayload | null {
      if (!active) return null
      if (extra.bidValue != null) active.bidValue = extra.bidValue
      const payload: ModalClosePayload = {
        modal: active.modal,
        method,
        last_element: active.lastElement,
        interaction_count: active.interactionCount,
        time_open_ms: elapsed(now),
        slot_position: active.slotPosition,
        bid_value: active.bidValue,
        source: active.source,
        converted: method === 'checkout'
      }
      active = null
      return payload
    }
  }
}

export interface TimerApi {
  setTimeout: (fn: () => void, ms: number) => unknown
  clearTimeout: (handle: unknown) => void
}

const defaultTimers: TimerApi = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>)
}

/** Debounce final: emite solo el ultimo valor tras `delayMs` sin nuevos valores. */
export function createTrailingBuffer<T>(delayMs: number, flush: (value: T) => void, timers: TimerApi = defaultTimers) {
  let pending: { value: T } | null = null
  let handle: unknown = null

  function drain(): void {
    if (!pending) return
    const value = pending.value
    pending = null
    flush(value)
  }

  return {
    push(value: T): void {
      pending = { value }
      if (handle !== null) timers.clearTimeout(handle)
      handle = timers.setTimeout(() => {
        handle = null
        drain()
      }, delayMs)
    },
    flush(): void {
      if (handle !== null) {
        timers.clearTimeout(handle)
        handle = null
      }
      drain()
    },
    cancel(): void {
      if (handle !== null) {
        timers.clearTimeout(handle)
        handle = null
      }
      pending = null
    }
  }
}
