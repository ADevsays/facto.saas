<script setup lang="ts">
import { computed } from 'vue'
import { Megaphone } from 'lucide-vue-next'
import { AD_SLOT_COUNT } from '../const/slots'
import { useKeycapSound } from '~/composables/useKeycapSound'
import { useLanguage } from '~/composables/useLanguage'
import { useAdAnalytics } from '../composables/useAdAnalytics'
import type { AdPlacement } from '../const/analytics'
import es from '../locales/es.json'
import en from '../locales/en.json'

const props = withDefaults(
  defineProps<{
    freeSlots?: number
    compact?: boolean
    rail?: boolean
    placement?: AdPlacement
  }>(),
  {
    freeSlots: AD_SLOT_COUNT,
    compact: false,
    rail: false
  }
)

const emit = defineEmits<{
  (e: 'click'): void
}>()

const { t } = useLanguage({ es, en })
const { playNextKeySound } = useKeycapSound()
const analytics = useAdAnalytics()

const freeSlotsText = computed(() => {
  if (props.freeSlots === 0) return t.value.cta.auction_active
  return t.value.cta.free_slots.replace('{count}', String(props.freeSlots)).replace('{total}', String(AD_SLOT_COUNT))
})

const compactText = computed(() => {
  if (props.freeSlots === 0) return t.value.cta.bid
  return `${props.freeSlots}/${AD_SLOT_COUNT}`
})

function handleClick() {
  playNextKeySound()
  if (props.placement) analytics.trackCtaClick({ placement: props.placement })
  emit('click')
}
</script>

<template>
  <button
    type="button"
    :aria-label="t.cta.title"
    @click="handleClick"
    :class="[
      'ad-cta relative overflow-hidden shrink-0 flex items-center cursor-pointer select-none transition-all duration-500',
      rail ? 'ad-cta--rail flex-col justify-center text-center w-full h-full' : compact ? 'gap-1.5 rounded-xl px-3 h-10 bg-[#0f0f12]/95 shadow-lg' : 'gap-3 rounded-2xl px-4 py-3 md:h-[86px]'
    ]"
  >
    <span class="ad-cta__spin-ring" aria-hidden="true" />
    <span class="ad-cta__inner" aria-hidden="true" />
    <Megaphone :class="['ad-cta__icon relative z-10 shrink-0 transition-all duration-500', compact ? 'w-4 h-4' : 'w-6 h-6']" aria-hidden="true" />
    
    <div v-if="!compact" class="relative z-10 flex flex-col gap-0.5">
      <p class="ad-cta__title text-sm font-sans font-medium whitespace-nowrap transition-all duration-500">{{ t.cta.title }}</p>
      <p class="ad-cta__sub text-xs font-sans font-extralight tracking-[0.08em] whitespace-nowrap transition-all duration-500">{{ freeSlotsText }}</p>
    </div>

    <span v-else class="relative z-10 text-[11px] font-mono font-medium text-white/90 whitespace-nowrap">
      {{ compactText }}
    </span>
  </button>
</template>

<style scoped>
.ad-cta {
  --cta-radius: 1rem;
  border-radius: var(--cta-radius);
  opacity: 0.78;
  background-color: rgba(255, 255, 255, 0.08);
}
.ad-cta__spin-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 220%;
  aspect-ratio: 1;
  transform: translate(-50%, -50%);
  background: conic-gradient(
    from 0deg,
    transparent 0%,
    transparent 65%,
    rgba(255, 255, 255, 0.35) 82%,
    #00d4ff 96%,
    transparent 100%
  );
  animation: cta-border-spin 4s linear infinite;
  pointer-events: none;
}
.ad-cta__inner {
  position: absolute;
  inset: 1.5px;
  border-radius: calc(var(--cta-radius) - 1.5px);
  background-color: #0f0f12;
  transition: background-color 300ms;
  pointer-events: none;
}
@keyframes cta-border-spin {
  to {
    transform: translate(-50%, -50%) rotate(360deg);
  }
}
.ad-cta__icon  { opacity: 0.65; filter: grayscale(1); }
.ad-cta__title { color: rgba(255,255,255,0.78); }
.ad-cta__sub   { color: rgba(255,255,255,0.58); }

.ad-cta:hover {
  opacity: 1;
  box-shadow: 0 0 22px rgba(0, 212, 255, 0.18);
}
.ad-cta:hover .ad-cta__inner {
  background-color: #16161b;
}
.ad-cta:hover .ad-cta__icon  { opacity: 1; filter: grayscale(0); color: #00d4ff; }
.ad-cta:hover .ad-cta__title { color: rgba(255,255,255,1); }
.ad-cta:hover .ad-cta__sub   { color: rgba(255,255,255,0.75); }
.ad-cta--rail {
  --cta-radius: 0.625rem;
  padding: 0.625rem 0.5rem;
  gap: 0.5rem;
}
.ad-cta--rail .ad-cta__icon { width: 1.75rem; height: 1.75rem; }
.ad-cta--rail > div { gap: 0.25rem; }
.ad-cta--rail .ad-cta__title { font-size: 0.75rem; line-height: 0.9375rem; font-weight: 600; letter-spacing: 0.02em; }
.ad-cta--rail .ad-cta__sub { font-size: 0.625rem; line-height: 0.875rem; letter-spacing: 0.06em; }
.ad-cta:focus-visible { outline: 2px solid #00d4ff; outline-offset: 2px; }
</style>
