import { ref, computed, watch } from 'vue'
import type { Ref } from 'vue'
import type { AdSlot } from '../types'
import { AD_SLOT_COUNT, getAdSlotBasePrice, getAdSlotMinBid, validateAdBid } from '../const/slots'
import { useAdAnalytics } from './useAdAnalytics'
import { useLanguage } from '~/composables/useLanguage'
import es from '../locales/es.json'
import en from '../locales/en.json'

/** Maps a checkout error (server `data.code` or client validation code) to a localized message. */
export function formatAdCheckoutError(
  messages: Record<string, string>,
  code: string | undefined,
  vars: { slot?: number, min?: number, price?: number }
): string {
  const template = (code && messages[code]) || messages.generic || ''
  return template
    .replace('{slot}', String(vars.slot ?? ''))
    .replace('{min}', String(vars.min ?? ''))
    .replace('{price}', String(vars.price ?? ''))
}

export function useAdCheckout(options: {
  selectedSlot: Ref<number>
  targetPrice: Ref<number | null>
  targetAdName: Ref<string | null>
  slots: Ref<AdSlot[] | null | undefined>
  onCheckoutSuccess?: () => void
}) {
  const { selectedSlot, targetPrice, targetAdName, slots, onCheckoutSuccess } = options
  const analytics = useAdAnalytics()
  const { t } = useLanguage({ es, en })

  const customBid = ref(getAdSlotBasePrice(selectedSlot.value))
  const isCreatingCheckout = ref(false)
  const checkoutError = ref('')

  const allSlotsList = computed(() => {
    const result: Array<{
      position: number
      isAvailable: boolean
      currentPrice: number
      nextPrice: number
      ad: any
    }> = []

    for (let i = 1; i <= AD_SLOT_COUNT; i++) {
      const existing = slots.value?.find(s => s.position === i)
      const base = getAdSlotBasePrice(i)
      if (existing) {
        result.push(existing)
      } else {
        result.push({
          position: i,
          isAvailable: true,
          currentPrice: base,
          nextPrice: base,
          ad: null
        })
      }
    }

    return result
  })

  const currentSlotData = computed(() => {
    if (!slots.value) return null
    return slots.value.find(s => s.position === selectedSlot.value) || null
  })

  const minPrice = computed(() => {
    if (currentSlotData.value) {
      const slotMin = getAdSlotMinBid(selectedSlot.value, currentSlotData.value)
      if (targetPrice.value !== null && targetPrice.value !== undefined) {
        return Math.max(slotMin, targetPrice.value)
      }
      return slotMin
    }
    return targetPrice.value || getAdSlotBasePrice(selectedSlot.value)
  })

  const isSlotAvailable = computed(() => {
    if (!currentSlotData.value) return true
    return currentSlotData.value.isAvailable
  })

  function selectSlot(position: number) {
    selectedSlot.value = position
    targetPrice.value = null
    targetAdName.value = null
    const target = slots.value?.find(s => s.position === position)
    const base = getAdSlotMinBid(position, target)
    customBid.value = base
  }

  function decrementBid() {
    if (customBid.value > minPrice.value) {
      customBid.value--
    }
  }

  function incrementBid(amount = 1) {
    customBid.value += amount
  }

  function syncBidWithMin() {
    const target = slots.value?.find(s => s.position === selectedSlot.value)
    const base = target ? getAdSlotMinBid(selectedSlot.value, target) : (targetPrice.value || getAdSlotBasePrice(selectedSlot.value))
    customBid.value = Math.max(base, minPrice.value)
  }

  watch([selectedSlot, targetPrice], () => {
    syncBidWithMin()
  }, { immediate: true })

  async function startCheckout() {
    isCreatingCheckout.value = true
    checkoutError.value = ''
    if (customBid.value < minPrice.value) {
      customBid.value = minPrice.value
    }
    const messages = t.value.modal.sale.checkout_errors as Record<string, string>
    const check = validateAdBid(selectedSlot.value, customBid.value, currentSlotData.value)
    if (!check.ok) {
      checkoutError.value = formatAdCheckoutError(messages, check.code, { slot: check.position, min: check.minPrice, price: customBid.value })
      isCreatingCheckout.value = false
      return
    }

    try {
      const res = await $fetch<{ ok: boolean; checkoutUrl: string }>('/api/ads/checkout', {
        method: 'POST',
        body: {
          slot: selectedSlot.value,
          price: customBid.value
        }
      })

      if (res?.checkoutUrl) {
        if (typeof window !== 'undefined') {
          window.open(res.checkoutUrl, '_blank')
        }
        isCreatingCheckout.value = false
        analytics.trackCheckoutStarted({ slotPosition: selectedSlot.value, bidAmount: customBid.value })
        if (onCheckoutSuccess) onCheckoutSuccess()
      } else {
        throw new Error('No se pudo generar la URL de pago')
      }
    } catch (err: any) {
      analytics.trackCheckoutFailed({
        slotPosition: selectedSlot.value,
        reason: String(err?.statusCode ?? err?.data?.statusCode ?? 'unknown')
      })
      const data = err?.data?.data ?? err?.data ?? {}
      checkoutError.value = formatAdCheckoutError(messages, data.code, {
        slot: data.slot ?? selectedSlot.value,
        min: data.minPrice ?? minPrice.value,
        price: data.price ?? customBid.value
      })
      isCreatingCheckout.value = false
    }
  }

  return {
    customBid,
    minPrice,
    allSlotsList,
    currentSlotData,
    isSlotAvailable,
    isCreatingCheckout,
    checkoutError,
    selectSlot,
    decrementBid,
    incrementBid,
    syncBidWithMin,
    startCheckout
  }
}
