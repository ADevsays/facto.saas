<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowUpRight, Crown } from 'lucide-vue-next'
import { useAdsSlots } from '../composables/useAdsSlots'
import { getAdSlotBasePrice } from '../const/slots'
import { buildAdTargetUrl } from '../utils/target-url'
import { safeHref } from '~/utils/safeUrl'
import { useAddAdModal } from '~/composables/useAddAdModal'
import { useKeycapSound } from '~/composables/useKeycapSound'
import { useAdAnalytics, useAdImpression, type AdImpressionSnapshot } from '../composables/useAdAnalytics'
import { useLanguage } from '~/composables/useLanguage'
import es from '../locales/es.json'
import en from '../locales/en.json'

const { openBuy } = useAddAdModal()
const { safeSlots } = useAdsSlots()
const { t } = useLanguage({ es, en })
const { playNextKeySound } = useKeycapSound()
const analytics = useAdAnalytics()
const rootRef = ref<HTMLElement | null>(null)

const slot = computed(() => safeSlots.value.find(item => item.position === 1))
const ad = computed(() => (slot.value && !slot.value.isAvailable ? slot.value.ad : null))
const price = computed(() => slot.value?.currentPrice ?? getAdSlotBasePrice(1))
const targetUrl = computed(() => buildAdTargetUrl(ad.value?.url ?? ''))
const imageError = ref(false)
const initial = computed(() => (ad.value?.name || 'A').charAt(0).toUpperCase())

watch(() => ad.value?.image_url, () => {
  imageError.value = false
})

useAdImpression({
  target: rootRef,
  snapshot: (): AdImpressionSnapshot | null => slot.value
    ? { placement: 'hunt_featured', slotPosition: 1, state: ad.value ? 'occupied' : 'available', adId: ad.value?.id, price: price.value, face: 0 }
    : null
})

function onAdClick() {
  playNextKeySound()
  analytics.trackAdClick({ placement: 'hunt_featured', slotPosition: 1, adId: ad.value?.id })
}

function onEmptyClick() {
  analytics.trackAvailableSlotClick({ placement: 'hunt_featured', slotPosition: 1, price: price.value })
  openBuy(1, price.value, null, 'featured')
}
</script>

<template>
  <component
    :is="ad ? 'a' : 'button'"
    v-if="slot"
    ref="rootRef"
    :href="ad ? safeHref(targetUrl) : undefined"
    :target="ad ? '_blank' : undefined"
    :rel="ad ? 'noopener noreferrer' : undefined"
    :type="ad ? undefined : 'button'"
    :aria-label="ad ? ad.name : t.empty.title"
    class="group relative isolate flex w-full items-center gap-4 sm:gap-5 rounded-2xl border border-dashed border-[#FFD700]/35 bg-surface-home-card px-4 sm:px-5 py-[28.5px] sm:py-[32.5px] text-left cursor-pointer transition-colors duration-500 hover:border-[#FFD700]/60 hover:bg-[#FFD700]/[0.04]"
    @click="ad ? onAdClick() : onEmptyClick()"
  >
    <div class="shrink-0 w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-[#030305] border border-[#FFD700]/25 flex items-center justify-center overflow-hidden">
      <img
        v-if="ad?.image_url && !imageError"
        :src="ad.image_url"
        :alt="ad.name"
        class="w-full h-full object-contain"
        @error="imageError = true"
      />
      <span v-else class="font-serif text-lg font-bold text-[#FFD700]">{{ ad ? initial : '1' }}</span>
    </div>

    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-2 min-w-0">
        <h2 class="truncate text-[15px] sm:text-base font-semibold text-white tracking-tight">
          {{ ad ? ad.name : t.empty.title }}
        </h2>
        <span class="shrink-0 inline-flex items-center gap-1 rounded-md border border-[#FFD700]/40 bg-[#FFD700]/10 px-1.5 py-px font-mono text-[10px] leading-4 text-[#FFD700]">
          <Crown :size="11" aria-hidden="true" />
          #1 AD
        </span>
      </div>
      <p class="mt-1 truncate text-sm font-extralight tracking-[0.02em] text-neutral-300">
        {{ ad ? ad.description : `${t.empty.bid_from} $${price}` }}
      </p>
    </div>

    <span class="shrink-0 flex items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-white/10 bg-[#030305] shadow-[0_4px_12px_rgba(0,0,0,0.45)] text-[#FFD700] transition-all duration-500 group-hover:border-[#FFD700]/40">
      <ArrowUpRight :size="16" aria-hidden="true" />
    </span>
  </component>
</template>
