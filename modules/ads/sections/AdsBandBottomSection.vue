<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import AdCard from '../components/AdCard.vue'
import AdEmptyCard from '../components/AdEmptyCard.vue'
import AdCtaCard from '../components/AdCtaCard.vue'
import { useAdsSlots } from '../composables/useAdsSlots'
import { getAdSlotBasePrice } from '../const/slots'
import { useAdsDirection } from '../composables/useAdsDirection'
import { useAddAdModal } from '~/composables/useAddAdModal'
import type { AdSlot } from '../types'

const { openBuy, openCta } = useAddAdModal()
const { freeSlotsCount, safeSlots } = useAdsSlots()
const { getDirection } = useAdsDirection()

const track = computed<AdSlot[]>(() => [
  ...safeSlots.value,
  ...safeSlots.value,
  ...safeSlots.value
])

const sectionRef = ref<HTMLElement | null>(null)
const trackRef = ref<HTMLElement | null>(null)
const isHovered = ref(false)

let rafId: number
let position = 0
let lastTime = 0
let autoDirection = 1
let userScrollTimeout: ReturnType<typeof setTimeout>
let isUserScrolling = false
let autoScrollReady = false
const SPEED = 28
const INITIAL_DELAY = 2500

function getLoopWidth() {
  const first = trackRef.value?.children[0] as HTMLElement | undefined
  const next = trackRef.value?.children[safeSlots.value.length] as HTMLElement | undefined
  return first && next ? next.offsetLeft - first.offsetLeft : 0
}

function wrap(pos: number, limit: number) {
  if (limit <= 0) return pos
  while (pos >= limit) pos -= limit
  while (pos < 0) pos += limit
  return pos
}

function tick(timestamp: number) {
  if (!lastTime) lastTime = timestamp
  const dt = Math.min((timestamp - lastTime) / 1000, 0.1)
  lastTime = timestamp

  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && window.matchMedia('(max-width: 1279px)').matches && autoScrollReady && !isHovered.value && !isUserScrolling && trackRef.value) {
    const limit = getLoopWidth()
    if (limit > 0) {
      position = wrap(position + autoDirection * SPEED * dt, limit)
      trackRef.value.style.transform = `translateX(${-position}px)`
    }
  }
  rafId = requestAnimationFrame(tick)
}

function onWheel(e: WheelEvent) {
  e.preventDefault()
  autoScrollReady = true
  if (trackRef.value) {
    const limit = getLoopWidth()
    position = wrap(position + e.deltaX + e.deltaY * 0.3, limit)
    trackRef.value.style.transform = `translateX(${-position}px)`
  }
  isUserScrolling = true
  clearTimeout(userScrollTimeout)
  userScrollTimeout = setTimeout(() => { isUserScrolling = false }, 1200)
}

let isDragging = false
let dragStartX = 0
let dragMoved = false
const DRAG_THRESHOLD = 5

function onPointerDown(e: PointerEvent) {
  isDragging = true
  dragStartX = e.clientX
  dragMoved = false
  autoScrollReady = true
  isUserScrolling = true
  clearTimeout(userScrollTimeout)
}

function onPointerMove(e: PointerEvent) {
  if (!isDragging) return
  const dx = e.clientX - dragStartX
  if (Math.abs(dx) > DRAG_THRESHOLD) dragMoved = true
  if (!dragMoved) return

  dragStartX = e.clientX
  if (trackRef.value) {
    const limit = getLoopWidth()
    position = wrap(position - dx, limit)
    trackRef.value.style.transform = `translateX(${-position}px)`
  }
}

function onPointerUp() {
  if (!isDragging) return
  isDragging = false
  clearTimeout(userScrollTimeout)
  userScrollTimeout = setTimeout(() => { isUserScrolling = false }, 1200)
}

function onClickCapture(e: MouseEvent) {
  if (dragMoved) {
    e.preventDefault()
    e.stopPropagation()
  }
}

function onEmptySlotClick(pos: number) {
  if (dragMoved) return
  const slotData = safeSlots.value.find(s => s.position === pos)
  const price = slotData?.currentPrice ?? getAdSlotBasePrice(pos)
  openBuy(pos, price, null, 'band_card')
}

let delayTimeout: ReturnType<typeof setTimeout>

onMounted(() => {
  autoDirection = getDirection()
  const el = sectionRef.value
  if (el) {
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('click', onClickCapture, true)
  }
  document.addEventListener('pointermove', onPointerMove)
  document.addEventListener('pointerup', onPointerUp)
  document.addEventListener('pointercancel', onPointerUp)
  rafId = requestAnimationFrame(tick)
  delayTimeout = setTimeout(() => { autoScrollReady = true }, INITIAL_DELAY)
})

onUnmounted(() => {
  const el = sectionRef.value
  if (el) {
    el.removeEventListener('wheel', onWheel)
    el.removeEventListener('pointerdown', onPointerDown)
    el.removeEventListener('click', onClickCapture, true)
  }
  document.removeEventListener('pointermove', onPointerMove)
  document.removeEventListener('pointerup', onPointerUp)
  document.removeEventListener('pointercancel', onPointerUp)
  cancelAnimationFrame(rafId)
  clearTimeout(userScrollTimeout)
  clearTimeout(delayTimeout)
})
</script>

<template>
  <section
    ref="sectionRef"
    class="ads-mobile-band w-full overflow-hidden pt-2 border-t border-white/10 bg-[#030305]/95 backdrop-blur-md fixed bottom-0 left-0 right-0 z-30 block xl:hidden shadow-[0_-8px_30px_rgba(0,0,0,0.85)]"
    @mouseenter="isHovered = true"
    @mouseleave="isHovered = false"
  >
    <div class="overflow-hidden w-full relative">
      <div ref="trackRef" class="ads-track-mobile">
        <template v-for="(slot, i) in track" :key="`bot-${slot.position}-${i}`">
          <AdCard
            v-if="!slot.isAvailable && slot.ad"
            v-bind="slot.ad"
            :position="slot.position"
            :ad-id="slot.ad.id"
            :slot-price="slot.nextPrice"
            placement="band_bottom"
          />
          <AdEmptyCard
            v-else
            :position="slot.position"
            :price="slot.currentPrice"
            placement="band_bottom"
            @click="onEmptySlotClick"
          />
        </template>
      </div>

      <!-- Mobile CTA Compact Button at the end of the bottom row -->
      <div
        class="absolute right-0 top-0 bottom-0 flex items-center pr-2 pl-6 pointer-events-none"
        style="background: linear-gradient(to right, transparent, #030305cc 35%, #030305 100%);"
      >
        <AdCtaCard
          :free-slots="freeSlotsCount"
          :compact="true"
          placement="band_bottom"
          @click="openCta()"
          class="pointer-events-auto cursor-pointer"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.ads-mobile-band { padding-bottom: calc(8px + env(safe-area-inset-bottom, 0px)); }
/* Pastillas compactas en móvil: una sola línea (logo + título + acción), borde fino, sin descripción. */
.ads-track-mobile :deep(.ad-card),
.ads-track-mobile :deep(.empty-ad-card) {
  width: clamp(190px, 58vw, 250px);
  max-width: none;
  height: 44px;
  padding: 0 0.625rem;
  gap: 0.5rem;
  border-width: 1px;
  border-radius: 0.875rem;
}
.ads-track-mobile :deep(.ad-card__desc),
.ads-track-mobile :deep(.empty-ad-card__sub) { display: none; }
.ads-track-mobile :deep(.ad-card__logo),
.ads-track-mobile :deep(.empty-ad-card__badge) {
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 0.5rem;
  font-size: 0.75rem;
}
.ads-track-mobile :deep(.ad-card p),
.ads-track-mobile :deep(.empty-ad-card p) { font-size: 12px; line-height: 1.1; }
.ads-track-mobile :deep(.empty-ad-card > div:last-child) { height: 1.75rem; padding: 0 0.625rem; font-size: 11px; }

.ads-track-mobile {
  display: flex;
  gap: 0.5rem;
  padding: 0 0.5rem;
  width: max-content;
  will-change: transform;
  touch-action: none;
  cursor: grab;
}
</style>

