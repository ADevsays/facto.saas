<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useKeycapSound } from '~/composables/useKeycapSound'
import { buildAdTargetUrl } from '../utils/target-url'
import { safeHref } from '~/utils/safeUrl'
import { useAdAnalytics, useAdImpression } from '../composables/useAdAnalytics'
import type { AdPlacement } from '../const/analytics'

const props = defineProps<{
  name: string
  description: string
  url: string
  image_url: string
  position?: number
  rail?: boolean
  adId?: string
  placement?: AdPlacement
  slotPrice?: number | null
  face?: number
  faceVisible?: boolean
}>()

const { playNextKeySound } = useKeycapSound()
const analytics = useAdAnalytics()
const imageError = ref(false)
const rootRef = ref<HTMLElement | null>(null)

// Sin placement la tarjeta no cuenta impresiones ni clicks (p. ej. previews del formulario).
useAdImpression({
  target: rootRef,
  snapshot: () => props.placement
    ? { placement: props.placement, slotPosition: props.position ?? 0, state: 'occupied', adId: props.adId, price: props.slotPrice ?? null, face: props.face ?? 0 }
    : null,
  faceVisible: () => props.faceVisible !== false
})

function handleClick() {
  playNextKeySound()
  if (props.placement) {
    analytics.trackAdClick({ placement: props.placement, slotPosition: props.position ?? 0, adId: props.adId })
  }
}

watch(
  () => props.image_url,
  () => {
    imageError.value = false
  }
)

const targetUrl = computed(() => buildAdTargetUrl(props.url))

const isPositionOne = computed(() => props.position === 1)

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

const cardColor = computed(() => {
  if (isPositionOne.value) return '#FFD700'
  const pos = props.position ? props.position : 2
  return AD_PALETTE[(pos - 2) % AD_PALETTE.length]
})
</script>

<template>
  <a
    v-if="rail"
    ref="rootRef"
    :href="safeHref(targetUrl)"
    target="_blank"
    rel="noopener noreferrer"
    @click="handleClick"
    :class="['ad-card ad-rail-card group flex flex-col items-center justify-center text-center gap-3 rounded-xl px-4 py-4 cursor-pointer transition-colors duration-300 select-none border w-full h-full relative overflow-hidden', isPositionOne ? 'gold-glow-border bg-[#453b10] hover:bg-[#544811]' : '']"
    :style="!isPositionOne ? {
      borderColor: `${cardColor}38`,
      backgroundColor: `color-mix(in srgb, ${cardColor} 22%, #131316)`,
      boxShadow: `0 0 18px ${cardColor}12`,
      '--card-color': cardColor
    } : {}"
  >
    <div v-if="isPositionOne" class="absolute inset-0 pointer-events-none gold-sheen" />
    <img
      v-if="image_url && !imageError"
      :src="image_url"
      :alt="name"
      @error="imageError = true"
      class="object-contain rounded-lg shrink-0 w-10 h-10 relative z-10"
    />
    <div
      v-else
      class="w-10 h-10 rounded-lg border shrink-0 flex items-center justify-center font-sans font-bold text-base relative z-10 select-none"
      :style="isPositionOne ? {
        backgroundColor: 'rgba(255,215,0,0.15)',
        borderColor: 'rgba(255,215,0,0.45)',
        color: '#FFD700'
      } : {
        backgroundColor: `${cardColor}18`,
        borderColor: `${cardColor}40`,
        color: cardColor
      }"
    >
      {{ (name || 'A').charAt(0).toUpperCase() }}
    </div>
    <div class="flex flex-col items-center gap-1.5 min-w-0 w-full relative z-10">
      <p class="text-white font-sans font-semibold text-[16px] leading-5 truncate max-w-full">
        {{ name }}
      </p>
      <p class="text-neutral-300 text-[13px] font-sans font-extralight leading-5 line-clamp-2">
        {{ description }}
      </p>
    </div>
  </a>

  <a
    v-else
    ref="rootRef"
    :href="safeHref(targetUrl)"
    target="_blank"
    rel="noopener noreferrer"
    @click="handleClick"
    :class="[
      'ad-card group shrink-0 flex items-center gap-3.5 md:gap-4 rounded-2xl px-4 py-3 md:px-5 md:py-3.5 cursor-pointer transition-all duration-500 select-none border-[3px] bg-surface-home-card w-[282px] sm:w-[312px] md:w-[342px] max-w-[342px] h-[74px] md:h-[82px] relative overflow-hidden',
      isPositionOne
        ? 'gold-glow-border bg-[#453b10] hover:bg-[#544811] hover:scale-[1.01]'
        : ''
    ]"
    :style="!isPositionOne ? {
      backgroundColor: `color-mix(in srgb, ${cardColor} 22%, #131316)`,
      borderColor: `${cardColor}66`,
      boxShadow: `0 0 16px ${cardColor}15`,
      '--card-color': cardColor
    } : {}"
  >
    <!-- Slot 1 Top Highlight Sheen -->
    <div
      v-if="isPositionOne"
      class="absolute inset-0 pointer-events-none gold-sheen opacity-40 group-hover:opacity-70 transition-opacity"
    ></div>

    <!-- Logo or Fallback Initial -->
    <img
      v-if="image_url && !imageError"
      :src="image_url"
      :alt="name"
      @error="imageError = true"
      class="ad-card__logo object-contain rounded-xl shrink-0 w-10 h-10 md:w-11 md:h-11"
    />
    <div
      v-else
      :class="[
        'ad-card__logo rounded-2xl shrink-0 flex items-center justify-center font-serif font-bold tracking-tight leading-none transition-all duration-300 select-none',
        'w-10 h-10 md:w-11 md:h-11 text-[12px] md:text-[16px]'
      ]"
      :style="isPositionOne ? {
        backgroundColor: 'rgba(255,215,0,0.15)',
        borderColor: 'rgba(255,215,0,0.5)',
        color: '#FFD700'
      } : {
        backgroundColor: `${cardColor}18`,
        borderColor: `${cardColor}40`,
        color: cardColor
      }"
    >
      {{ (name || 'A').charAt(0).toUpperCase() }}
    </div>

    <!-- Content (takes remaining width) -->
    <div class="flex-1 min-w-0 flex flex-col justify-center gap-0.5 relative z-10">
      <div class="flex items-center gap-1.5">
        <p :class="[
          'text-white font-sans font-medium whitespace-nowrap truncate',
          'text-[12px] md:text-[13px]'
        ]">
          {{ name }}
        </p>
        <span
          class="text-[9px] font-sans font-bold uppercase tracking-wider px-1.5 py-0.2 rounded border shrink-0"
          :style="isPositionOne ? {
            color: '#FFD700',
            backgroundColor: 'rgba(255,215,0,0.15)',
            borderColor: 'rgba(255,215,0,0.5)'
          } : {
            color: cardColor,
            backgroundColor: `${cardColor}18`,
            borderColor: `${cardColor}40`
          }"
        >
          {{ isPositionOne ? '👑 #1 Ad' : 'Ad' }}
        </span>
      </div>
      <p class="ad-card__desc text-neutral-300 text-[11px] md:text-xs font-sans font-extralight tracking-[0.06em] leading-snug line-clamp-2">
        {{ description }}
      </p>
    </div>

    <!-- External Link Arrow with dynamic accent -->
    <div
      class="ml-auto pl-1 shrink-0 transition-colors relative z-10"
      :style="{ color: isPositionOne ? 'rgba(255,215,0,0.7)' : `${cardColor}80` }"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="group-hover:translate-x-0.5 transition-transform">
        <path d="M7 17L17 7M17 7H7M17 7V17"/>
      </svg>
    </div>
  </a>
</template>

<style scoped>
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

.ad-card:focus-visible { outline: 2px solid white; outline-offset: 2px; }
.ad-card {
  position: relative;
  border-style: dashed;
}

.ad-card:not(.gold-glow-border):hover {
  border-color: var(--card-color) !important;
  background-color: color-mix(in srgb, var(--card-color) 28%, #131316) !important;
  box-shadow: 0 0 24px color-mix(in srgb, var(--card-color) 35%, transparent) !important;
}

.gold-glow-border {
  border-color: rgba(255, 215, 0, 0.7);
  box-shadow: 0 0 16px rgba(255, 215, 0, 0.28), inset 0 0 12px rgba(255, 215, 0, 0.08);
  animation: gold-pulse 3s ease-in-out infinite;
}

.gold-sheen {
  background: linear-gradient(
    115deg,
    transparent 20%,
    rgba(255, 215, 0, 0.12) 45%,
    rgba(255, 255, 255, 0.2) 50%,
    rgba(255, 215, 0, 0.12) 55%,
    transparent 80%
  );
  background-size: 200% 100%;
  animation: sheen-move 4s linear infinite;
}

@keyframes gold-pulse {
  0%, 100% {
    border-color: rgba(255, 215, 0, 0.6);
    box-shadow: 0 0 14px rgba(255, 215, 0, 0.25), inset 0 0 8px rgba(255, 215, 0, 0.05);
  }
  50% {
    border-color: rgba(255, 215, 0, 0.95);
    box-shadow: 0 0 24px rgba(255, 215, 0, 0.45), inset 0 0 14px rgba(255, 215, 0, 0.12);
  }
}

@keyframes sheen-move {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}
</style>
