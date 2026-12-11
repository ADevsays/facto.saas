import { ref } from 'vue'
import type { AdModalCloseMethod, AdModalSource } from '../const/analytics'
import { normalizeAdModalSource, normalizeCloseMethod } from '../utils/ad-analytics'
import { useAdAnalytics } from './useAdAnalytics'
import { getAdSlotBasePrice } from '../const/slots'
import type { AdSlot } from '../types'

const isOpen = ref(false)
const mode = ref<'sale' | 'setup'>('sale')
const selectedSlot = ref(1)
const targetPrice = ref<number | null>(null)
const targetAdName = ref<string | null>(null)
const setupToken = ref<string | null>(null)
const verifiedEmail = ref<string>('')

export function useAddAdModal() {
  const analytics = useAdAnalytics()
  const slotsState = useState<AdSlot[]>('facto_ads_slots_data', () => [])

  function open(slot: number = 1, price?: number | null, adName?: string | null, source?: AdModalSource) {
    mode.value = 'sale'
    selectedSlot.value = slot
    targetPrice.value = price ?? null
    targetAdName.value = adName ?? null
    setupToken.value = null
    isOpen.value = true
    analytics.startModalSession({
      modal: 'bid',
      source: normalizeAdModalSource(source, 'dashboard'),
      slotPosition: slot,
      price: price ?? null,
      isOutbid: adName != null
    })
  }

  function openBuy(slot: number = 1, price?: number | null, adName?: string | null, source?: AdModalSource) {
    open(slot, price, adName, source)
  }

  // CTA "Anúnciate aquí": abre el mismo modal de compra preseleccionando el primer puesto libre.
  // Si no queda ninguno libre, preselecciona el puesto ocupado más barato de robar (puja).
  function openCta(source?: AdModalSource) {
    const slots = slotsState.value || []
    const free = slots.find(s => s.isAvailable)
    if (free) {
      open(free.position, free.currentPrice ?? getAdSlotBasePrice(free.position), null, source ?? 'cta')
      return
    }
    const cheapest = [...slots].sort((x, y) => (x.nextPrice ?? Infinity) - (y.nextPrice ?? Infinity))[0]
    if (cheapest) open(cheapest.position, cheapest.nextPrice, cheapest.ad?.name ?? null, source ?? 'cta')
    else open(1, getAdSlotBasePrice(1), null, source ?? 'cta')
  }

  function openForSetup(slot: number = 1, token?: string | null, email?: string | null) {
    mode.value = 'setup'
    selectedSlot.value = slot
    setupToken.value = token || null
    if (email) {
      verifiedEmail.value = email
    }
    targetPrice.value = null
    targetAdName.value = null
    isOpen.value = true
  }

  function close(method?: AdModalCloseMethod, bidValue: number | null = null) {
    isOpen.value = false
    mode.value = 'sale'
    targetPrice.value = null
    targetAdName.value = null
    setupToken.value = null
    analytics.endModalSession(normalizeCloseMethod(method, 'close_button'), bidValue)
  }

  return {
    isOpen,
    mode,
    selectedSlot,
    targetPrice,
    targetAdName,
    setupToken,
    verifiedEmail,
    open,
    openBuy,
    openCta,
    openForSetup,
    close
  }
}
