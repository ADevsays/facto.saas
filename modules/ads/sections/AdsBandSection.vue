<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { AdSlot } from '../types'
import AdCard from '../components/AdCard.vue'
import AdEmptyCard from '../components/AdEmptyCard.vue'
import { useAdsSlots } from '../composables/useAdsSlots'
import { getAdSlotBasePrice } from '../const/slots'
import { useAddAdModal } from '~/composables/useAddAdModal'
import type { AdPlacement } from '../const/analytics'

const props = withDefaults(defineProps<{ placement?: AdPlacement }>(), { placement: 'band_left' })

const { openBuy } = useAddAdModal()
const { safeSlots } = useAdsSlots()

const turn = ref(0)
const paused = ref(false)
const reducedMotion = ref(false)
const route = useRoute()
const onHuntRoute = computed(() => /^(\/en)?\/hunt(\/|$)/.test(route.path))
const railSlots = computed<AdSlot[]>(() => {
  const slots = safeSlots.value
  return onHuntRoute.value ? [slots[11], ...slots.slice(1, 10)].filter((slot): slot is AdSlot => Boolean(slot)) : slots.slice(0, 10)
})
const pairs = computed(() => railSlots.value.slice(0, 5).map((front, index) => [front, railSlots.value[index + 5] || front]))
let timer: ReturnType<typeof setInterval> | undefined
let motionQuery: MediaQueryList | undefined
function syncMotion() { reducedMotion.value = motionQuery?.matches ?? false }
function startTimer() {
  clearInterval(timer)
  timer = setInterval(() => {
    if (!paused.value && !reducedMotion.value && !document.hidden) {
      turn.value = turn.value === 0 ? 1 : 0
    }
  }, 12000)
}
function onVisibilityChange() {
  if (document.hidden) {
    clearInterval(timer)
  } else {
    startTimer()
  }
}
onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  syncMotion()
  motionQuery.addEventListener('change', syncMotion)
  document.addEventListener('visibilitychange', onVisibilityChange)
  startTimer()
})
onUnmounted(() => {
  clearInterval(timer)
  motionQuery?.removeEventListener('change', syncMotion)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
function onEmptySlotClick(position: number) {
  const slot = safeSlots.value.find(item => item.position === position)
  openBuy(position, slot?.currentPrice ?? getAdSlotBasePrice(position), null, 'band_card')
}
</script>

<template>
  <aside class="ads-rail" aria-label="Anuncios" @mouseenter="paused = true" @mouseleave="paused = false" @focusin="paused = true" @focusout="paused = false">
    <div class="ads-grid">
      <div v-for="(pair, index) in pairs" :key="index" class="ad-scene">
        <div class="ad-rotor" :style="{ transform: `rotateY(${turn * 180}deg)` }">
          <div v-for="(slot, face) in pair" :key="face" class="ad-face" :class="{ 'ad-face--back': face === 1 }" :inert="turn % 2 !== face" :aria-hidden="turn % 2 !== face">
            <AdCard v-if="!slot.isAvailable && slot.ad" v-bind="slot.ad" :position="slot.position" :ad-id="slot.ad.id" :slot-price="slot.nextPrice" :placement="props.placement" :face="face" :face-visible="turn % 2 === face" rail />
            <AdEmptyCard v-else :position="slot.position" :price="slot.currentPrice" :placement="props.placement" :face="face" :face-visible="turn % 2 === face" rail @click="onEmptySlotClick" />
          </div>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.ads-rail { display: none; padding: 12px 16px; }
.ads-grid { display: grid; grid-template-columns: repeat(5, 240px); gap: 20px; overflow-x: auto; padding-block: 2px; }
.ad-scene { aspect-ratio: 277 / 153; min-height: 0; perspective: 1000px; container-type: inline-size; }
.ad-rotor { position: relative; height: 100%; width: 100%; transform-style: preserve-3d; transition: transform 900ms cubic-bezier(.4, 0, .2, 1); }
.ad-face { position: absolute; inset: 0; backface-visibility: hidden; -webkit-backface-visibility: hidden; }
.ad-face--back { transform: rotateY(180deg); }
@media (min-width: 1280px) {
  .ads-rail { position: fixed; inset: 0 auto 0 0; z-index: 20; width: var(--ad-rail-width); height: 100dvh; display: flex; flex-direction: column; overflow: visible; padding-right: 6px; }
  .ads-grid { flex: 1; min-height: 0; grid-template-columns: minmax(0, 1fr); grid-template-rows: repeat(5, minmax(0, 1fr)); gap: calc(clamp(8px, 1.4dvh, 20px) + 5px); overflow: visible; padding-block: 0; }
  .ad-scene { aspect-ratio: auto; height: 100%; }
}
@media (prefers-reduced-motion: reduce) { .ad-rotor { transition: none; } }
</style>
