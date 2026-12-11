<script setup lang="ts">
import { ref, nextTick, onUnmounted, watch } from 'vue'
import { useOtpModal } from '~/composables/useOtpModal'
import { useFounderSession } from '~/composables/useFounderSession'
import OtpCodeInput from '~/ui/components/OtpCodeInput.vue'

const { isOpen, config, close } = useOtpModal()
const { checkSession, startups } = useFounderSession()
const router = useRouter()
const localePath = useLocalePath()
const { t } = useI18n()
const { $posthog } = useNuxtApp()

const step = ref<'email' | 'otp'>('email')
const email = ref('')
const loading = ref(false)
const error = ref('')
let errorTimer: ReturnType<typeof setTimeout> | null = null

const otpCode = ref('')
const otpInput = ref<InstanceType<typeof OtpCodeInput> | null>(null)
const resendCountdown = ref(0)
let resendTimer: ReturnType<typeof setInterval> | null = null

watch(isOpen, (val) => {
  if (typeof document !== 'undefined') {
    document.body.style.overflow = val ? 'hidden' : ''
  }
  if (val) {
    step.value = 'email'
    email.value = config.value.email || ''
    otpCode.value = ''
    error.value = ''
  } else {
    if (resendTimer) clearInterval(resendTimer)
    if (errorTimer) clearTimeout(errorTimer)
  }
})

function showError(msg: string) {
  error.value = msg
  if (errorTimer) clearTimeout(errorTimer)
  errorTimer = setTimeout(() => {
    error.value = ''
  }, 4500)
}

function startResendCountdown() {
  resendCountdown.value = 60
  if (resendTimer) clearInterval(resendTimer)
  resendTimer = setInterval(() => {
    resendCountdown.value--
    if (resendCountdown.value <= 0 && resendTimer) {
      clearInterval(resendTimer)
      resendTimer = null
    }
  }, 1000)
}

onUnmounted(() => {
  if (resendTimer) clearInterval(resendTimer)
  if (errorTimer) clearTimeout(errorTimer)
})

function handleClose() {
  close()
}

async function handleSendOtp() {
  const cleanEmail = email.value.trim().toLowerCase()
  if (!cleanEmail) {
    showError(t('auth.err_email'))
    return
  }

  loading.value = true
  error.value = ''

  try {
    if (config.value.beforeSendOtp) {
      await config.value.beforeSendOtp(cleanEmail)
    }

    if (config.value.sendOtpFn) {
      await config.value.sendOtpFn(cleanEmail)
    } else {
      await $fetch('/api/auth/send-otp', {
        method: 'POST',
        body: { email: cleanEmail }
      })
    }

    step.value = 'otp'
    startResendCountdown()
    nextTick(() => otpInput.value?.focus(0))
  } catch (err: any) {
    showError(err.data?.message || err.data?.statusMessage || err.message || t('auth.err_send'))
  } finally {
    loading.value = false
  }
}

async function submitOtp() {
  const code = otpCode.value
  if (code.length < 6) {
    showError(t('auth.err_code_length'))
    return
  }

  loading.value = true
  error.value = ''
  const cleanEmail = email.value.trim().toLowerCase()

  try {
    if (config.value.verifyOtpFn) {
      await config.value.verifyOtpFn(cleanEmail, code)
    } else {
      await $fetch('/api/auth/verify-otp', {
        method: 'POST',
        body: {
          email: cleanEmail,
          code
        }
      })
    }

    await checkSession(true)
    $posthog?.capture('founder_signed_in')

    if (config.value.onSuccess) {
      await config.value.onSuccess({
        email: cleanEmail
      })
      handleClose()
    } else {
      handleClose()
      if (startups.value.length > 0) {
        router.push(localePath(`/dashboard/saas/${startups.value[0].slug}`))
      } else {
        router.push(localePath('/dashboard/startups'))
      }
    }
  } catch (err: any) {
    showError(err.data?.message || err.data?.statusMessage || err.message || t('auth.err_invalid_code'))
    otpInput.value?.clear()
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div>
    <Transition name="backdrop">
      <div v-if="isOpen" class="fixed inset-0 z-[95] bg-black/80 backdrop-blur-md" @click="handleClose" />
    </Transition>

    <Transition name="fade">
      <div v-if="isOpen" class="otp-sheet-wrap fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 pointer-events-none" @click.self="handleClose">
        <div class="otp-sheet relative w-full sm:max-w-[440px] max-h-[92dvh] overflow-y-auto overscroll-contain bg-[#0c0c10] border border-white/10 border-b-0 sm:border-b rounded-t-3xl sm:rounded-3xl px-5 pt-7 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-8 shadow-[0_30px_100px_rgba(0,0,0,0.85)] flex flex-col pointer-events-auto">
          <!-- Tirador (solo móvil) -->
          <span class="sm:hidden absolute top-2.5 left-1/2 -translate-x-1/2 h-1 w-10 rounded-full bg-white/15" aria-hidden="true" />
          <!-- Close button -->
          <button
            type="button"
            @click="handleClose"
            aria-label="Cerrar" class="absolute top-4 right-3 sm:top-5 sm:right-5 text-neutral-400 hover:text-white p-2.5 sm:p-1 rounded-full hover:bg-white/5 transition-colors cursor-pointer"
          >
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>

          <!-- Step 1: Email -->
          <div v-if="step === 'email'" class="flex flex-col">
            <div class="mb-5 sm:mb-6 pr-8">
              <span class="text-[10px] font-mono tracking-widest text-[#00D4FF] uppercase block mb-1.5">
                {{ config.badge || t('auth.badge') }}
              </span>
              <h2 class="font-serif text-2xl text-white font-medium">
                {{ config.title || t('auth.title') }}
              </h2>
              <p class="text-xs text-neutral-400 mt-1.5 leading-relaxed font-light">
                {{ config.description || t('auth.desc') }}
              </p>
            </div>

            <form @submit.prevent="handleSendOtp" class="space-y-4">
              <div>
                <label class="block text-xs text-neutral-300 font-medium mb-2">
                  {{ config.emailLabel || t('auth.email_label') }}
                </label>
                <input
                  v-model="email"
                  type="email"
                  required
                  :placeholder="config.emailPlaceholder || t('auth.email_placeholder')"
                  class="w-full px-4 py-3.5 sm:py-3 rounded-2xl bg-white/[0.03] border border-white/10 text-white placeholder-neutral-500 text-base sm:text-sm focus:outline-none focus:border-[#00D4FF]/60 focus:bg-white/[0.05] transition-all"
                />
              </div>

              <div v-if="error" class="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400">
                {{ error }}
              </div>

              <button
                type="submit"
                :disabled="loading"
                class="w-full h-12 px-4 rounded-2xl bg-white text-black font-medium text-sm hover:scale-[1.01] active:scale-[0.99] transition-all duration-300 shadow-[0_0_20px_rgba(255,255,255,0.2)] disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
              >
                <span v-if="loading" class="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin"></span>
                <span>{{ loading ? ((config.submitButtonText || config.sendButtonText) ? 'Enviando...' : t('auth.sending_code')) : (config.submitButtonText || config.sendButtonText || t('auth.send_code')) }}</span>
              </button>
            </form>
          </div>

          <!-- Step 2: OTP -->
          <div v-else class="flex flex-col">
            <div class="mb-5 sm:mb-6 pr-8">
              <span class="text-[10px] font-mono tracking-widest text-[#00D4FF] uppercase block mb-1.5">
                {{ config.otpBadge || t('auth.otp_badge') }}
              </span>
              <h2 class="font-serif text-2xl text-white font-medium">
                {{ config.otpTitle || t('auth.otp_title') }}
              </h2>
              <p class="text-xs text-neutral-400 mt-1.5 leading-relaxed font-light">
                {{ config.otpDesc || t('auth.otp_desc') }}
                <strong class="text-white font-medium">{{ email }}</strong>.
              </p>
            </div>

            <div class="space-y-4 sm:space-y-5">
              <OtpCodeInput ref="otpInput" v-model="otpCode" :disabled="loading" @complete="submitOtp" />

              <div v-if="error" class="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400">
                {{ error }}
              </div>

              <button
                type="button"
                @click="submitOtp"
                :disabled="loading"
                class="w-full h-12 px-4 rounded-2xl bg-white text-black font-medium text-sm hover:scale-[1.01] active:scale-[0.99] transition-all duration-300 shadow-[0_0_20px_rgba(255,255,255,0.2)] disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
              >
                <span v-if="loading" class="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin"></span>
                <span>{{ loading ? (config.verifyButtonText ? 'Verificando...' : t('auth.verifying')) : (config.verifyButtonText || t('auth.verify_btn')) }}</span>
              </button>

              <div class="flex items-center justify-between text-xs sm:text-sm pt-1">
                <button
                  type="button"
                  @click="step = 'email'"
                  class="py-2.5 -my-2.5 text-neutral-400 hover:text-white transition-colors cursor-pointer"
                >
                  {{ t('auth.change_email') }}
                </button>
                <button
                  type="button"
                  :disabled="resendCountdown > 0 || loading"
                  @click="handleSendOtp"
                  class="py-2.5 -my-2.5 text-neutral-400 hover:text-[#00D4FF] disabled:opacity-40 disabled:hover:text-neutral-400 transition-colors cursor-pointer"
                >
                  {{ resendCountdown > 0 ? t('auth.resend_in', { seconds: resendCountdown }) : t('auth.resend_code') }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.backdrop-enter-active,
.backdrop-leave-active {
  transition: opacity 0.3s ease;
}
.backdrop-enter-from,
.backdrop-leave-to {
  opacity: 0;
}

.fade-enter-active,
.fade-leave-active {
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: scale(0.96) translateY(8px);
}
@media (max-width: 639px) {
  .fade-enter-from,
  .fade-leave-to {
    transform: translateY(40px);
  }
}
</style>
