<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Loader2, X } from 'lucide-vue-next'
import { useAddAdModal } from '../composables/useAddAdModal'
import { useAdsSlots } from '../composables/useAdsSlots'
import { useAdCheckout } from '../composables/useAdCheckout'
import { useAdSetupForm } from '../composables/useAdSetupForm'
import { useAdAnalytics } from '../composables/useAdAnalytics'
import type { AdModalCloseMethod } from '../const/analytics'
import { useLanguage } from '~/composables/useLanguage'
import { useOtpModal } from '~/composables/useOtpModal'
import { useFounderSession } from '~/composables/useFounderSession'
import { useKeycapSound } from '~/composables/useKeycapSound'

import AddAdBidControls from './AddAdBidControls.vue'
import AddAdSetupForm from './AddAdSetupForm.vue'
import AddAdSuccessState from './AddAdSuccessState.vue'

import es from '../locales/es.json'
import en from '../locales/en.json'
import { AD_SLOT_COUNT } from '../const/slots'

const route = useRoute()
const router = useRouter()
const localePath = useLocalePath()
const { t } = useLanguage({ es, en })
const { open: openOtpModal } = useOtpModal()
const { founder, checkSession } = useFounderSession()
const { playNextKeySound } = useKeycapSound()

const { isOpen, mode, selectedSlot, targetPrice, targetAdName, setupToken, verifiedEmail, close, openForSetup } = useAddAdModal()
const analytics = useAdAnalytics()
const { slots, refresh: refreshSlots, freeSlotsCount } = useAdsSlots()
const animatedSlot = ref<number | null>(null)
let selectionAnimationTimer: ReturnType<typeof setTimeout> | undefined

const availabilityColor = computed(() => {
  const count = Math.max(0, Math.min(AD_SLOT_COUNT, freeSlotsCount.value))
  const ratio = count / AD_SLOT_COUNT
  const hue = ratio <= 0.75
    ? (ratio / 0.75) * 35
    : 35 + ((ratio - 0.75) / 0.25) * 107
  return `hsl(${hue} 92% 60%)`
})

const {
  customBid,
  minPrice,
  allSlotsList,
  isSlotAvailable,
  isCreatingCheckout,
  checkoutError,
  selectSlot,
  decrementBid,
  incrementBid,
  syncBidWithMin,
  startCheckout
} = useAdCheckout({
  selectedSlot,
  targetPrice,
  targetAdName,
  slots,
  onCheckoutSuccess: () => close('checkout', customBid.value)
})

const isFirstSelected = computed(() => selectedSlot.value === 1)
const accentColor = computed(() => isFirstSelected.value ? '#FFD700' : '#00D4FF')
const slotPartner = computed(() => selectedSlot.value <= 5 ? selectedSlot.value + 5 : selectedSlot.value <= 10 ? selectedSlot.value - 5 : 0)

function fmt(tpl: string, vars: Record<string, string | number>) {
  return Object.entries(vars).reduce((acc, [k, v]) => acc.split(`{${k}}`).join(String(v)), tpl)
}

type PreviewCell = { n: number, mine: boolean }

// Riel izquierdo (#1..#5): el puesto elegido (<=10) reemplaza a su pareja de la columna.
const leftRail = computed<PreviewCell[]>(() =>
  [1, 2, 3, 4, 5].map(r => {
    const sel = selectedSlot.value
    const n = sel <= 10 && ((sel - 1) % 5) + 1 === r ? sel : r
    return { n, mine: n === sel }
  })
)
const rightRail = computed<PreviewCell[]>(() => [11, 12].map(n => ({ n, mine: n === selectedSlot.value })))

// Barra móvil: el puesto elegido entre sus vecinos.
const barCells = computed(() => {
  const sel = selectedSlot.value
  const pos = sel === 1 ? [1, 2, 3] : sel === AD_SLOT_COUNT ? [AD_SLOT_COUNT - 2, AD_SLOT_COUNT - 1, AD_SLOT_COUNT] : [sel - 1, sel, sel + 1]
  return pos.map(n => {
    const s = allSlotsList.value.find(x => x.position === n)
    return { n, mine: n === sel, free: s ? s.isAvailable : true }
  })
})

const previewCaption = computed(() => {
  const slot = selectedSlot.value
  const key = slot <= 10 ? 'preview_caption_left' : 'preview_caption_right'
  return fmt(t.value.modal.sale[key], { slot, partner: slotPartner.value })
})
const barCaption = computed(() => fmt(t.value.modal.sale.preview_caption_bar, { slot: selectedSlot.value }))

const saleNote = computed(() => {
  const slot = selectedSlot.value
  if (!isSlotAvailable.value) return fmt(t.value.modal.sale.note_taken, { slot, below: minPrice.value - 1 })
  if (slot === 1) return fmt(t.value.modal.sale.note_free_first, { price: minPrice.value })
  return fmt(t.value.modal.sale.note_free, { slot, price: minPrice.value })
})

function railCellClass(c: PreviewCell) {
  return c.mine
    ? (c.n === 1 ? 'border-[#FFD700] bg-[#FFD700]/[0.08] shadow-[0_0_16px_rgba(255,215,0,0.15)]' : 'border-[#00D4FF] bg-[#00D4FF]/[0.08] shadow-[0_0_16px_rgba(0,212,255,0.2)]')
    : 'border-white/10 bg-[#0c0c10] opacity-55'
}

const {
  email,
  isValidatingToken,
  isSubmitting,
  setupSuccess,
  setupError,
  isUploadingImage,
  uploadError,
  form,
  resetSetup,
  validateToken,
  handleFileUpload,
  submitSetup
} = useAdSetupForm({
  selectedSlot,
  onSuccess: () => {
    setTimeout(() => {
      close()
      resetSetup()
      router.push(localePath('/dashboard/ads'))
    }, 2000)
  }
})

function dismiss(method: AdModalCloseMethod) {
  if (method === 'close_button') analytics.recordModalInteraction('close_button')
  close(method, customBid.value)
}

function onCheckoutClick() {
  analytics.recordModalInteraction('checkout_button', { slotPosition: selectedSlot.value, bidValue: customBid.value })
  startCheckout()
}

async function onSelectSlot(pos: number) {
  analytics.recordModalInteraction('slot_row', { slotPosition: pos })
  const changed = pos !== selectedSlot.value
  selectSlot(pos)
  if (changed) playNextKeySound()
  animatedSlot.value = null
  await nextTick()
  animatedSlot.value = pos
  if (selectionAnimationTimer) clearTimeout(selectionAnimationTimer)
  selectionAnimationTimer = setTimeout(() => {
    animatedSlot.value = null
  }, 360)
}

function handleSubmitSetup() {
  // El monto lo fija el pago verificado en el servidor; el de la URL ya no se usa.
  submitSetup()
}

function startAdSetupFlow(slot = selectedSlot.value) {
  const currentEmail = verifiedEmail.value || founder.value?.email
  if (currentEmail) {
    email.value = currentEmail
    openForSetup(slot, setupToken.value, currentEmail)
    return
  }

  close()
  openOtpModal({
    mode: 'ad_setup',
    title: t.value.modal.setup.title,
    badge: t.value.modal.setup.subtitle,
    description: t.value.modal.setup.step1_desc,
    emailLabel: t.value.modal.setup.step1_email_label,
    emailPlaceholder: t.value.modal.setup.step1_email_placeholder,
    submitButtonText: t.value.modal.setup.step1_continue || 'Continuar',
    beforeSendOtp: async (emailToVerify) => {
      const res = await $fetch<any>('/api/ads/session', {
        params: {
          email: emailToVerify.trim().toLowerCase(),
          token: setupToken.value || undefined
        }
      })
      if (!res?.ok) {
        throw new Error(t.value.modal.setup.no_payment_found || 'No se encontró un pago activo para este correo.')
      }
    },
    onSuccess: async ({ email: verified }) => {
      verifiedEmail.value = verified
      email.value = verified
      openForSetup(slot, setupToken.value, verified)
    }
  })
}

watch(isOpen, async (val) => {
  if (typeof document !== 'undefined') {
    document.body.style.overflow = val ? 'hidden' : ''
  }
  if (val) {
    syncBidWithMin()

    await refreshSlots()

    if (route.query.slot) {
      const qSlot = Number(route.query.slot)
      if (qSlot >= 1 && qSlot <= AD_SLOT_COUNT) {
        selectedSlot.value = qSlot
      }
    }

    syncBidWithMin()

    if (mode.value === 'setup') {
      if (!verifiedEmail.value && !founder.value) await checkSession()
      if (!isOpen.value) return
      const tokenToValidate = setupToken.value || (typeof route.query.token === 'string' ? route.query.token : null)
      if (tokenToValidate) {
        await validateToken(tokenToValidate)
      }
      if (verifiedEmail.value) {
        email.value = verifiedEmail.value
      } else if (founder.value?.email) {
        email.value = founder.value.email
      } else if (!email.value && !isValidatingToken.value) {
        startAdSetupFlow(selectedSlot.value)
      }
    }
  } else {
    resetSetup()
    targetPrice.value = null
    targetAdName.value = null
    syncBidWithMin()
  }
})

watch(minPrice, (newMin) => {
  if (customBid.value < newMin) {
    customBid.value = newMin
  }
})
</script>

<template>
  <Transition name="backdrop">
    <div v-if="isOpen" class="fixed inset-0 z-[90] bg-black/55 backdrop-blur-md" @click="dismiss('backdrop')" />
  </Transition>

  <Transition name="fade">
    <div v-if="isOpen" class="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 pointer-events-none" @click.self="dismiss('backdrop')">
      <div
        class="ad-modal-shell relative w-full max-w-[540px] min-h-0 bg-[#0c0c10] border border-white/10 rounded-3xl overflow-hidden shadow-[0_30px_100px_rgba(0,0,0,0.85)] flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] pointer-events-auto"
      >
        <!-- Header -->
        <div class="px-5 pt-6 pb-2 sm:px-[34px] sm:pt-[30px] flex items-start justify-between gap-3">
          <div class="flex flex-col gap-2.5 min-w-0">
            <h2 class="font-serif font-medium text-[27px] sm:text-[32px] text-white tracking-[-0.015em] leading-[1.1] whitespace-normal break-words">
              <template v-if="mode === 'setup'">{{ t.modal.setup.title }}</template>
              <template v-else>{{ t.modal.sale.title_start }} <em class="italic text-[#00D4FF]">{{ t.modal.sale.title_highlight }}</em></template>
            </h2>
            <p
              v-if="mode === 'setup'"
              class="text-[11px] sm:text-xs font-mono font-normal text-neutral-400 tracking-[0.04em]"
            >
              {{ t.modal.setup.subtitle }}
            </p>
            <template v-else>
              <p class="hidden sm:block text-sm font-light leading-[1.55] text-neutral-300">{{ t.modal.sale.subtitle }}</p>
              <p class="sm:hidden text-sm font-light leading-[1.55] text-neutral-300">{{ t.modal.sale.subtitle_mobile }}</p>
            </template>
          </div>
          <button
            type="button"
            @click="dismiss('close_button')"
            :aria-label="t.modal.sale.close"
            class="text-neutral-500 hover:text-white transition-colors w-11 h-11 -mr-3 -mt-2.5 rounded-lg hover:bg-white/5 shrink-0 cursor-pointer flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[#00D4FF]"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Body -->
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[22px] sm:px-[34px] sm:pb-7 pt-3 flex flex-col gap-4 custom-scrollbar">

          <!-- SALE MODE -->
          <template v-if="mode === 'sale'">
            <div class="flex flex-col gap-5">
              <!-- Vista previa -->
              <section class="flex flex-col gap-2">
                <span class="font-mono text-[11px] tracking-[0.1em] uppercase text-neutral-500">{{ t.modal.sale.preview_label }}</span>

                <!-- Escritorio: rieles -->
                <div class="hidden sm:flex gap-2.5 rounded-[14px] border border-white/10 bg-[#07070a] p-2.5" aria-hidden="true">
                  <div class="flex-none w-[118px] flex flex-col gap-1">
                    <div
                      v-for="c in leftRail"
                      :key="'l' + c.n"
                      class="h-7 box-border rounded-lg border px-[7px] flex items-center gap-1.5 transition-all"
                      :class="railCellClass(c)"
                    >
                      <span class="flex-none font-mono text-[9px] font-bold" :style="{ color: c.mine ? accentColor : '#737373' }">#{{ c.n }}</span>
                      <div class="flex-none w-4 h-4 rounded bg-white/10 flex items-center justify-center font-serif text-[10px]">
                        <template v-if="c.mine">T</template>
                      </div>
                      <span v-if="c.mine" class="text-[9px] font-bold whitespace-nowrap text-white">{{ t.modal.sale.preview_you }}</span>
                      <span v-else class="h-[5px] flex-1 rounded-[3px] bg-white/[0.18]" />
                    </div>
                  </div>
                  <div class="flex-1 min-w-0 flex flex-col gap-[9px] pt-[3px] opacity-50">
                    <span class="h-2 w-[55%] rounded bg-white/20" />
                    <span class="h-1.5 w-[80%] rounded-[3px] bg-white/10" />
                    <span class="h-[22px] w-[65%] rounded-full bg-white/[0.07] mt-1" />
                    <span class="h-10 rounded-lg bg-white/5 mt-1.5" />
                    <span class="h-6 rounded-lg bg-white/5" />
                  </div>
                  <div class="flex-none w-[118px] flex flex-col gap-1">
                    <span class="h-7 rounded-lg bg-white/5" />
                    <div
                      v-for="c in rightRail"
                      :key="'r' + c.n"
                      class="h-7 box-border rounded-lg border px-[7px] flex items-center gap-1.5 transition-all"
                      :class="railCellClass(c)"
                    >
                      <span class="flex-none font-mono text-[9px] font-bold" :style="{ color: c.mine ? accentColor : '#737373' }">#{{ c.n }}</span>
                      <div class="flex-none w-4 h-4 rounded bg-white/10 flex items-center justify-center font-serif text-[10px]">
                        <template v-if="c.mine">T</template>
                      </div>
                      <span v-if="c.mine" class="text-[9px] font-bold whitespace-nowrap text-white">{{ t.modal.sale.preview_you }}</span>
                      <span v-else class="h-[5px] flex-1 rounded-[3px] bg-white/[0.18]" />
                    </div>
                    <span class="h-7 rounded-lg bg-white/5" />
                    <span class="h-7 rounded-lg bg-white/5" />
                  </div>
                </div>

                <!-- Móvil: barra inferior -->
                <div class="sm:hidden rounded-[14px] border border-white/10 bg-[#07070a] overflow-hidden" aria-hidden="true">
                  <div class="p-3 flex flex-col gap-2 opacity-50">
                    <span class="h-[7px] w-[55%] rounded bg-white/20" />
                    <span class="h-7 rounded-lg bg-white/5" />
                  </div>
                  <div class="border-t border-white/10 bg-[#030305]/95 p-[7px] flex gap-1.5">
                    <div
                      v-for="m in barCells"
                      :key="'b' + m.n"
                      class="min-w-0 h-[38px] box-border rounded-xl border px-2 flex items-center gap-1.5 overflow-hidden transition-all"
                      :class="[
                        m.mine ? (m.n === 1 ? 'border-[#FFD700] bg-[#FFD700]/[0.08] shadow-[0_0_18px_rgba(255,215,0,0.15)]' : 'border-[#00D4FF] bg-[#00D4FF]/[0.08] shadow-[0_0_18px_rgba(0,212,255,0.18)]') : 'border-white/10 bg-[#0c0c10] opacity-60',
                        !m.mine && m.free ? 'border-dashed' : ''
                      ]"
                      :style="{ flex: m.mine ? 1.8 : 1 }"
                    >
                      <span class="flex-none font-mono text-[9px] font-bold" :style="{ color: m.n === 1 ? '#FFD700' : '#00D4FF' }">#{{ m.n }}</span>
                      <template v-if="m.mine">
                        <div class="flex-none w-5 h-5 rounded-md bg-white/10 flex items-center justify-center font-serif text-xs">T</div>
                        <span class="text-[11px] font-bold whitespace-nowrap text-white">{{ t.modal.sale.preview_you }}</span>
                      </template>
                      <span v-else-if="m.free" class="flex-1 text-center font-mono text-[9px] text-neutral-500">{{ t.modal.sale.preview_free }}</span>
                      <span v-else class="h-[5px] flex-1 rounded-[3px] bg-white/[0.18]" />
                    </div>
                  </div>
                </div>

                <span class="hidden sm:block text-xs font-light leading-normal text-neutral-400">{{ previewCaption }}</span>
                <span class="sm:hidden text-xs font-light leading-normal text-neutral-400">{{ barCaption }}</span>
              </section>

              <!-- Elige tu puesto -->
              <section class="flex flex-col gap-2">
                <div class="flex items-center justify-between">
                  <span class="font-mono text-[11px] tracking-[0.1em] uppercase text-neutral-500">{{ t.modal.sale.choose_label }}</span>
                  <span class="flex items-center gap-1.5 font-mono text-[11px] font-bold" :style="{ color: availabilityColor }">
                    <span class="w-1.5 h-1.5 rounded-full animate-pulse motion-reduce:animate-none" :style="{ backgroundColor: availabilityColor }" />
                    {{ fmt(t.modal.sale.spots_left, { count: freeSlotsCount, total: AD_SLOT_COUNT }) }}
                  </span>
                </div>

                <div class="grid grid-cols-6 sm:grid-cols-12 gap-[5px]">
                  <button
                    v-for="s in allSlotsList"
                    :key="s.position"
                    type="button"
                    @click="onSelectSlot(s.position)"
                    :aria-label="fmt(s.isAvailable ? t.modal.sale.slot_aria_free : t.modal.sale.slot_aria_taken, { slot: s.position })"
                    :aria-pressed="s.position === selectedSlot"
                    :class="[
                      'min-w-0 h-[38px] sm:h-9 rounded-lg font-mono text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center border px-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00D4FF]',
                      s.position === selectedSlot
                        ? (s.position === 1 ? 'border-[#FFD700] bg-[#FFD700]/20 text-[#FFD700]' : 'border-[#00D4FF] bg-[#00D4FF]/20 text-white')
                        : (!s.isAvailable
                          ? 'border-white/10 bg-transparent text-neutral-500 hover:text-neutral-300'
                          : (s.position === 1
                            ? 'border-[#FFD700] bg-[#030305] text-[#FFD700] hover:bg-[#FFD700]/10'
                            : 'border-white bg-white text-black hover:bg-neutral-100 hover:border-neutral-100'))
                    ]"
                  >
                    {{ s.position }}
                  </button>
                </div>

                <span
                  class="text-xs font-light leading-normal"
                  :class="isFirstSelected && isSlotAvailable ? 'text-[#FFD700]' : 'text-neutral-300'"
                >
                  {{ saleNote }}
                </span>
              </section>

              <AddAdBidControls
                :custom-bid="customBid"
                :min-price="minPrice"
                @update:custom-bid="customBid = $event"
                @decrement="decrementBid"
                @increment="incrementBid"
              />

            </div>
          </template>

          <!-- SETUP MODE -->
          <template v-else>
            <AddAdSuccessState v-if="setupSuccess" :selected-slot="selectedSlot" />
            <AddAdSetupForm
              v-else
              :email="email"
              :selected-slot="selectedSlot"
              :is-validating-token="isValidatingToken"
              :is-submitting="isSubmitting"
              :is-uploading-image="isUploadingImage"
              :upload-error="uploadError"
              :error-msg="setupError"
              :form="form"
              @update:email="email = $event"
              @change-email="startAdSetupFlow(selectedSlot)"
              @upload-file="handleFileUpload"
              @submit-setup="handleSubmitSetup"
            />
          </template>

        </div>

        <!-- Sticky footer CTA (always visible, like a cart checkout bar) -->
        <div v-if="mode === 'sale'" class="shrink-0 px-5 sm:px-[34px] pt-3 pb-4 sm:pb-5 flex flex-col gap-2 border-t border-white/10 bg-[#0c0c10]">
        <p v-if="checkoutError" class="text-red-400 text-xs px-1">{{ checkoutError }}</p>

        <!-- Primary CTA -->
        <button
          type="button"
          @click="onCheckoutClick"
          :disabled="isCreatingCheckout"
          class="w-full group inline-flex items-center justify-center gap-2.5 bg-white text-black font-bold uppercase tracking-[0.1em] sm:tracking-[0.16em] text-[13px] sm:text-sm px-2.5 py-[18px] rounded-2xl transition-all duration-300 hover:bg-[#f2f2f2] hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00D4FF]"
        >
          <Loader2 v-if="isCreatingCheckout" class="w-4 h-4 animate-spin" />
          <span class="whitespace-nowrap">
            {{ isCreatingCheckout ? t.modal.sale.generating_checkout : (isSlotAvailable ? t.modal.sale.occupy_cta : t.modal.sale.outbid_cta).replace('{price}', String(customBid)).replace('{slot}', String(selectedSlot)) }}
          </span>
        </button>
        <p class="text-center font-mono text-[11px] text-neutral-500">{{ t.modal.sale.trust_line }}</p>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity 0.25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

.backdrop-enter-active, .backdrop-leave-active { transition: opacity 0.25s ease; }
.backdrop-enter-from, .backdrop-leave-to { opacity: 0; }

.custom-scrollbar::-webkit-scrollbar { width: 4px; }
.custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
.custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 10px; }
.custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(0,212,255,0.3); }

.custom-scrollbar {
  -webkit-overflow-scrolling: touch;
  scrollbar-gutter: stable;
}

.animated-availability-frame {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  padding: 2px;
  border-radius: 16px;
}

.animated-availability-frame::before {
  content: '';
  position: absolute;
  width: 170%;
  aspect-ratio: 1;
  left: 50%;
  top: 50%;
  z-index: 0;
  background: conic-gradient(
    from 0deg,
    transparent 0deg,
    var(--availability-color) 75deg,
    transparent 145deg,
    transparent 220deg,
    var(--availability-color) 300deg,
    transparent 360deg
  );
  animation: animated-availability-border-spin 4.5s linear infinite;
}

.animated-availability-frame__content {
  position: relative;
  z-index: 1;
}

@keyframes animated-availability-border-spin {
  from { transform: translate(-50%, -50%) rotate(0deg); }
  to { transform: translate(-50%, -50%) rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .animated-availability-frame::before {
    animation: none;
  }
}

.slot-selection-pulse {
  animation: slot-selection-pulse 360ms ease-out;
}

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

@keyframes slot-selection-pulse {
  0% { transform: scale(0.985); box-shadow: 0 0 0 rgba(0, 212, 255, 0); }
  55% { transform: scale(1.015); box-shadow: 0 0 18px rgba(0, 212, 255, 0.16); }
  100% { transform: scale(1); box-shadow: 0 0 0 rgba(0, 212, 255, 0); }
}
</style>
