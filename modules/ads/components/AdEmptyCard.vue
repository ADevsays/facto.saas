<script setup lang="ts">
import { computed, ref } from 'vue'
import { useKeycapSound } from '~/composables/useKeycapSound'
import { useLanguage } from '~/composables/useLanguage'
import { getAdSlotBasePrice } from '../const/slots'
import { useAdAnalytics, useAdImpression } from '../composables/useAdAnalytics'
import type { AdPlacement } from '../const/analytics'
import es from '../locales/es.json'
import en from '../locales/en.json'

const props = defineProps<{
  position: number
  price?: number
  rail?: boolean
  placement?: AdPlacement
  face?: number
  faceVisible?: boolean
}>()

const emit = defineEmits<{
  (e: 'click', position: number): void
}>()

const { t } = useLanguage({ es, en })
const { playNextKeySound } = useKeycapSound()

const displayPrice = computed(() => props.price ?? getAdSlotBasePrice(props.position))
const analytics = useAdAnalytics()
const rootRef = ref<HTMLElement | null>(null)

// Sin placement la tarjeta no cuenta impresiones ni clicks.
useAdImpression({
  target: rootRef,
  snapshot: () => props.placement
    ? { placement: props.placement, slotPosition: props.position, state: 'available', price: displayPrice.value, face: props.face ?? 0 }
    : null,
  faceVisible: () => props.faceVisible !== false
})

const AD_PALETTE = [
  '#00D4FF', // Cyan
  '#a855f7', // Purple
  '#ec4899', // Pink
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#6366f1', // Indigo
  '#06b6d4', // Teal
  '#f97316', // Orange
  '#3b82f6', // Blue
  '#14b8a6', // Mint
  '#d946ef', // Fuchsia
  '#e11d48'  // Rose
]

const slotColor = computed(() => {
  if (props.position === 1) return '#FFD700'
  return AD_PALETTE[(props.position - 2) % AD_PALETTE.length]
})

function handleClick() {
  playNextKeySound()
  if (props.placement) {
    analytics.trackAvailableSlotClick({ placement: props.placement, slotPosition: props.position, price: displayPrice.value })
  }
  emit('click', props.position)
}
</script>

<template>
  <div
    v-if="rail"
    ref="rootRef"
    role="button"
    tabindex="0"
    @click="handleClick"
    @keydown.enter.prevent="handleClick"
    @keydown.space.prevent="handleClick"
    :class="['empty-ad-card ad-rail-card group flex flex-col items-center justify-center text-center gap-3 rounded-xl px-4 py-4 cursor-pointer transition-colors border w-full h-full', position === 1 ? 'border-[#FFD700] bg-[#FFD700]/[0.06] hover:bg-[#FFD700]/[0.12] shadow-[0_0_16px_rgba(255,215,0,0.15)]' : '']"
    :style="position !== 1 ? {
      '--slot-color': slotColor,
      borderColor: `${slotColor}80`,
      backgroundColor: `color-mix(in srgb, ${slotColor} 6%, #0c0c0f)`
    } : { '--slot-color': slotColor }"
  >
    <div class="w-10 h-10 rounded-lg border flex items-center justify-center text-base font-sans font-bold shrink-0" :style="{ backgroundColor: `${slotColor}1c`, borderColor: `${slotColor}55`, color: slotColor }">{{ position }}</div>
    <div class="flex flex-col items-center gap-1.5 min-w-0 w-full">
      <p class="text-white text-[16px] leading-5 font-sans font-semibold truncate max-w-full">{{ t.empty.title }}</p>
      <p class="text-[13px] leading-5 font-sans font-extralight text-neutral-300">{{ t.empty.bid_from }} <strong :style="{ color: slotColor }" class="font-semibold">${{ displayPrice }}</strong></p>
    </div>
  </div>

  <div
    v-else
    ref="rootRef"
    role="button"
    tabindex="0"
    @click="handleClick"
    :class="[
      'empty-ad-card group shrink-0 flex items-center gap-3.5 md:gap-4 rounded-2xl px-4 py-3 md:px-5 md:py-3.5 cursor-pointer transition-all duration-500 select-none border-[3px] w-[282px] sm:w-[312px] md:w-[342px] max-w-[342px] h-[74px] md:h-[82px]',
      position === 1
        ? 'border-[#FFD700] bg-[#FFD700]/[0.06] hover:bg-[#FFD700]/[0.12] shadow-[0_0_15px_rgba(255,215,0,0.2)] hover:shadow-[0_0_25px_rgba(255,215,0,0.4)]'
        : ''
    ]"
    :style="position !== 1 ? {
      '--slot-color': slotColor,
      borderColor: `${slotColor}80`,
      backgroundColor: `color-mix(in srgb, ${slotColor} 6%, #0c0c0f)`
    } : {}"
  >
    <div
      class="empty-ad-card__badge w-10 h-10 md:w-11 md:h-11 rounded-2xl border flex items-center justify-center text-[12px] md:text-[16px] font-serif font-bold tracking-tight leading-none transition-all duration-300 shrink-0 select-none"
      :style="position === 1 ? {
        backgroundColor: 'rgba(255,215,0,0.15)',
        borderColor: 'rgba(255,215,0,0.4)',
        color: '#FFD700',
        boxShadow: '0 0 10px rgba(255,215,0,0.25)'
      } : {
        backgroundColor: `${slotColor}12`,
        borderColor: `${slotColor}35`,
        color: slotColor
      }"
    >
      {{ position }}
    </div>

    <div class="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
      <p class="text-white text-[12px] md:text-[13px] font-sans font-medium whitespace-nowrap truncate group-hover:text-white transition-colors">
        {{ t.empty.title }}
      </p>
      <div class="empty-ad-card__sub flex items-center gap-1.5 text-neutral-400 text-[11px] md:text-xs font-sans font-extralight tracking-[0.05em] whitespace-nowrap group-hover:text-neutral-300 transition-colors">
        <svg 
          class="w-3.5 h-3.5 transition-colors shrink-0" 
          :style="{ color: position === 1 ? '#FFD700' : `${slotColor}99` }"
          viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"
        >
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <span>{{ t.empty.views }}</span>
      </div>
    </div>

    <div 
      :class="[
        'ml-auto shrink-0 inline-flex items-center justify-center gap-1.5 h-8 md:h-9 px-3 md:px-3.5 rounded-full text-[11px] md:text-xs font-sans font-medium border transition-all duration-500 whitespace-nowrap',
        position === 1
          ? 'border-[#FFD700]/40 bg-[#FFD700]/10 text-white group-hover:bg-[#FFD700] group-hover:text-black group-hover:border-[#FFD700] group-hover:shadow-[0_0_20px_rgba(255,215,0,0.5)]'
          : 'border-white/20 bg-white/[0.05] text-white/90 group-hover:bg-white group-hover:text-black group-hover:border-white group-hover:shadow-[0_0_15px_rgba(255,255,255,0.4)]'
      ]"
    >
      <span>{{ t.empty.bid_from }} <strong :style="{ color: position === 1 ? '#FFD700' : slotColor }" class="group-hover:!text-black font-bold font-mono transition-colors">${{ displayPrice }}</strong></span>
    </div>
  </div>
</template>

<style scoped>
.empty-ad-card { border-style: dashed; transition: border-color 200ms, background-color 200ms, box-shadow 200ms; }

.ad-rail-card > div:last-child > p { letter-spacing: 0.02em; }
.ad-rail-card > div:last-child > p:last-child { letter-spacing: 0.06em; }
.ad-rail-card {
  padding: 0.625rem 0.5rem;
  gap: 0.5rem;
  border-radius: 0.625rem;
}
.ad-rail-card > img,
.ad-rail-card > div:not(.gold-sheen):not(:last-child) {
  width: 1.875rem;
  height: 1.875rem;
  font-size: 0.75rem;
}
.ad-rail-card > div:last-child { gap: 0.25rem; }
.ad-rail-card > div:last-child > p:first-child {
  font-size: 0.75rem;
  line-height: 0.9375rem;
}
.ad-rail-card > div:last-child > p:last-child {
  font-size: 0.625rem;
  line-height: 0.875rem;
}

.empty-ad-card:hover {
  border-color: var(--slot-color) !important;
  background-color: color-mix(in srgb, var(--slot-color) 12%, #0c0c0f) !important;
  box-shadow: 0 0 20px color-mix(in srgb, var(--slot-color) 20%, transparent);
}
</style>
