<script setup lang="ts">
import { computed, watch } from 'vue'
import { useAddAdModal } from '~/composables/useAddAdModal'
import { useKeycapSound } from '~/composables/useKeycapSound'
import { useLanguage } from '~/composables/useLanguage'
import { ExternalLink, Flame, Sparkles } from 'lucide-vue-next'
import type { AdSlot } from '../types'
import { getAdSlotBasePrice } from '../const/slots'
import es from '../locales/es.json'
import en from '../locales/en.json'

import { useAdsSlots } from '../composables/useAdsSlots'
import { useAdAnalytics } from '../composables/useAdAnalytics'
import type { AdModalCloseMethod } from '../const/analytics'
import { buildAdTargetUrl } from '../utils/target-url'
import { safeHref } from '~/utils/safeUrl'

const { t } = useLanguage({ es, en })
const { isAuctionListOpen, closeAuctionList, openBuy } = useAddAdModal()
const { playNextKeySound } = useKeycapSound()
const analytics = useAdAnalytics()

const { safeSlots, freeSlotsCount, refresh: refreshSlots } = useAdsSlots()

const occupiedSlotsCount = computed(() => safeSlots.value.filter(s => !s.isAvailable).length)

const AD_PALETTE = [
  '#00D4FF',
  '#a855f7',
  '#ec4899',
  '#10b981',
  '#f59e0b',
  '#6366f1',
  '#06b6d4',
  '#f97316',
  '#3b82f6',
  '#14b8a6'
]

function getSlotAccent(position: number) {
  if (position === 1) return '#FFD700'
  return AD_PALETTE[(position - 2) % AD_PALETTE.length]
}

watch(isAuctionListOpen, (val) => {
  if (typeof document !== 'undefined') {
    document.body.style.overflow = val ? 'hidden' : ''
  }
  if (val) {
    refreshSlots()
  }
})

function dismissAuctionList(method: AdModalCloseMethod) {
  if (method === 'close_button') analytics.recordModalInteraction('close_button')
  closeAuctionList(method)
}

function onReclaimSlot(slot: AdSlot) {
  playNextKeySound()
  analytics.recordModalInteraction(slot.isAvailable ? 'occupy_button' : 'reclaim_button', { slotPosition: slot.position })
  closeAuctionList('to_bid_modal')
  const basePrice = getAdSlotBasePrice(slot.position)
  const price = slot.isAvailable ? (slot.currentPrice || basePrice) : slot.nextPrice
  openBuy(slot.position, price, slot.ad?.name, 'auction_list')
}
</script>

<template>
  <Transition name="backdrop">
    <div
      v-if="isAuctionListOpen"
      class="fixed inset-0 z-[90] bg-black/55 backdrop-blur-md"
      @click="dismissAuctionList('backdrop')"
    />
  </Transition>

  <Transition name="fade">
    <div
      v-if="isAuctionListOpen"
      class="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 pointer-events-none"
    >
      <div
        class="relative w-full max-w-2xl bg-[#030305] border border-white/10 rounded-3xl overflow-hidden shadow-[0_30px_100px_rgba(0,0,0,0.85)] flex flex-col max-h-[90vh] pointer-events-auto"
      >
        <!-- Header -->
        <div class="p-6 sm:p-8 pb-5 border-b border-white/10 bg-[#030305] flex flex-col gap-3.5">
          <div class="flex items-start justify-between">
            <div class="flex flex-col gap-1.5">
              <h2 class="font-serif text-3xl sm:text-4xl text-white tracking-tight leading-none flex items-center gap-3">
                <span>{{ t.auction_modal.title_start }} <span class="facto-effect">{{ t.auction_modal.title_highlight }}</span></span>
              </h2>
              <p class="text-xs font-sans font-extralight tracking-[0.06em] text-neutral-300">
                {{ t.auction_modal.description }}
              </p>
            </div>

            <button
              @click="dismissAuctionList('close_button')"
              class="text-neutral-500 hover:text-white transition-colors p-1.5 rounded-xl hover:bg-white/5 cursor-pointer"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- Summary Pills -->
          <div class="flex items-center gap-2.5 text-xs">
            <div class="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-mono text-[11px]">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              <span>{{ t.auction_modal.available_slots.replace('{count}', String(freeSlotsCount)) }}</span>
            </div>
            <div class="flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-elevated border border-white/10 text-neutral-300 font-mono text-[11px]">
              <span class="w-1.5 h-1.5 rounded-full bg-[#00D4FF]"></span>
              <span>{{ t.auction_modal.occupied_slots.replace('{count}', String(occupiedSlotsCount)) }}</span>
            </div>
            <div class="hidden sm:flex items-center gap-1 text-neutral-400 font-mono text-[11px] ml-auto">
              <span>{{ t.auction_modal.pricing_rule }}</span>
            </div>
          </div>
        </div>

        <!-- 10 Slots List -->
        <div class="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col gap-3 custom-scrollbar">
          <div
            v-for="s in safeSlots"
            :key="s.position"
            :class="[
              'flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5 p-4 rounded-2xl border transition-all duration-300',
              s.isAvailable ? 'border-dashed' : 'border-solid'
            ]"
            :style="s.isAvailable ? {
              borderColor: `${getSlotAccent(s.position)}75`,
              backgroundColor: `color-mix(in srgb, ${getSlotAccent(s.position)} 5%, #0c0c0f)`
            } : {
              borderColor: `${getSlotAccent(s.position)}45`,
              backgroundColor: `color-mix(in srgb, ${getSlotAccent(s.position)} 16%, #131316)`,
              boxShadow: s.position === 1 ? '0 0 22px rgba(255,215,0,0.12)' : 'none'
            }"
          >
            <!-- Slot Info & Startup Details -->
            <div class="flex items-center gap-3.5 min-w-0 flex-1">
              <!-- Position Number -->
              <div
                class="w-10 h-10 rounded-xl flex items-center justify-center font-mono font-bold text-sm shrink-0 border"
                :style="{
                  backgroundColor: `${getSlotAccent(s.position)}1c`,
                  borderColor: `${getSlotAccent(s.position)}55`,
                  color: getSlotAccent(s.position)
                }"
              >
                #{{ s.position }}
              </div>

              <!-- Occupied Slot Content -->
              <div v-if="!s.isAvailable && s.ad" class="flex flex-col min-w-0 flex-1 gap-0.5">
                <div class="flex items-center gap-2">
                  <img
                    v-if="s.ad.image_url"
                    :src="s.ad.image_url"
                    :alt="s.ad.name"
                    class="w-4 h-4 object-contain rounded shrink-0"
                  />
                  <p class="text-white font-semibold text-sm tracking-[0.02em] truncate">
                    {{ s.ad.name }}
                  </p>
                  <a
                    v-if="s.ad.url && safeHref(buildAdTargetUrl(s.ad.url))"
                    :href="safeHref(buildAdTargetUrl(s.ad.url))"
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    class="text-neutral-400 hover:text-[#00D4FF] transition-colors shrink-0"
                    :title="t.auction_modal.visit_site"
                  >
                    <ExternalLink class="w-3.5 h-3.5" />
                  </a>
                </div>
                <p class="text-xs text-neutral-300 font-extralight tracking-[0.04em] truncate">
                  {{ s.ad.description || t.auction_modal.startup_fallback }}
                </p>
                <p class="text-[11px] text-neutral-400 mt-0.5">
                  {{ t.auction_modal.paid_label }} <strong class="text-white font-mono">${{ s.currentPrice }} USD</strong>
                </p>
              </div>

              <!-- Empty Slot Content -->
              <div v-else class="flex flex-col min-w-0 flex-1 gap-0.5">
                <div class="flex items-center gap-2">
                  <Sparkles class="w-3.5 h-3.5" :style="{ color: getSlotAccent(s.position) }" />
                  <p class="text-white font-semibold text-sm tracking-[0.02em]">
                    {{ t.auction_modal.spot_free.replace('{position}', String(s.position)) }}
                  </p>
                </div>
                <p class="text-xs text-neutral-300 font-extralight tracking-[0.04em]">
                  {{ t.auction_modal.empty_spot_desc }}
                </p>
                <p
                  class="text-[11px] mt-0.5 font-mono font-medium"
                  :style="{ color: getSlotAccent(s.position) }"
                >
                  {{ t.auction_modal.base_price.replace('{price}', String(s.currentPrice ?? getAdSlotBasePrice(s.position))) }}
                </p>
              </div>
            </div>

            <!-- Action Button: Robarlo vs Ocupar -->
            <div class="flex items-center justify-end w-full sm:w-auto shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/5">
              <button
                v-if="!s.isAvailable"
                type="button"
                @click="onReclaimSlot(s)"
                :class="[
                  'w-full sm:w-[175px] group flex items-center justify-center gap-2 font-bold uppercase tracking-widest text-[10px] px-4 py-2.5 rounded-full transition-all duration-500 hover:scale-[1.03] active:scale-[0.98] cursor-pointer',
                  s.position === 1
                    ? 'bg-[#FFD700]/15 hover:bg-[#FFD700] text-[#FFD700] hover:text-black border border-[#FFD700]/50 shadow-[0_0_15px_rgba(255,215,0,0.2)]'
                    : 'bg-white text-black hover:bg-neutral-100 border border-white shadow-[0_0_15px_rgba(255,255,255,0.35)]'
                ]"
              >
                <Flame class="w-3.5 h-3.5 transition-transform group-hover:scale-110" />
                <span>{{ t.auction_modal.reclaim_btn.replace('{price}', String(s.nextPrice)) }}</span>
              </button>

              <button
                v-else
                type="button"
                @click="onReclaimSlot(s)"
                :class="[
                  'w-full sm:w-[175px] flex items-center justify-center gap-2 font-bold uppercase tracking-widest text-[10px] px-4 py-2.5 rounded-full transition-all duration-500 hover:scale-[1.03] active:scale-[0.98] cursor-pointer',
                  s.position === 1
                    ? 'bg-[#FFD700] text-black hover:bg-[#FFE033] shadow-[0_0_18px_rgba(255,215,0,0.35)]'
                    : 'bg-white text-black hover:bg-neutral-100 shadow-[0_0_15px_rgba(255,255,255,0.35)]'
                ]"
              >
                <span>{{ t.auction_modal.occupy_btn.replace('{price}', String(s.currentPrice ?? getAdSlotBasePrice(s.position))) }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div class="p-4 px-6 border-t border-white/10 bg-[#030305] flex items-center justify-between text-xs text-neutral-400 font-extralight tracking-[0.04em]">
          <span>{{ t.auction_modal.footer_realtime }}</span>
          <span class="text-neutral-300 font-mono">{{ t.auction_modal.footer_total }}</span>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity 0.3s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

.backdrop-leave-active { transition: opacity 0.3s ease; }
.backdrop-leave-to { opacity: 0; }

.custom-scrollbar::-webkit-scrollbar { width: 4px; }
.custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
.custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 10px; }
.custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(0,212,255,0.3); }

.facto-effect {
  background: linear-gradient(120deg, rgba(255,255,255,0) 30%, rgba(255,255,255,0.85) 50%, rgba(255,255,255,0) 70%);
  background-size: 200% auto;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: rgba(0, 212, 255, 0.35);
  filter: drop-shadow(0 0 15px rgba(0, 212, 255, 0.4));
  animation: facto-shine 12s ease-in-out infinite;
  display: inline-block;
}

@keyframes facto-shine {
  0% { background-position: -100% 0; }
  100% { background-position: 100% 0; }
}
</style>
