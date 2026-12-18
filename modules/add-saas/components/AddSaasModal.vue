<script setup lang="ts">
import { useAddSaasModal } from '~/composables/useAddSaasModal'
import { useAddSaasForm } from '../composables/useAddSaasForm'
import { useMercadoPagoAuth } from '../composables/useMercadoPagoAuth'

import AddSaasHeader from './AddSaasHeader.vue'
import AddSaasSuccess from './AddSaasSuccess.vue'
import AddSaasProviderSelection from './AddSaasProviderSelection.vue'
import AddSaasConnectionArea from './AddSaasConnectionArea.vue'
import AddSaasFormFields from './AddSaasFormFields.vue'
import AddSaasFooter from './AddSaasFooter.vue'

import es from '../locales/es.json'
import en from '../locales/en.json'
import huntEs from '~/modules/hunt/locales/es.json'
import huntEn from '~/modules/hunt/locales/en.json'

const { t } = useLanguage({ es, en })
const { t: huntT } = useLanguage({ es: huntEs, en: huntEn })

const { isOpen, close, editMode, fromClaimModal, source } = useAddSaasModal()
const showClaimModal = useState('claim-founder-modal-open', () => false)

const { 
  provider, 
  apiKey, 
  detectedMrr, 
  huntTagline,
  huntLongDescription,
  putInHunt,
  huntTaglineOptIn,
  huntTaglineValid,
  huntTaglineIssue,
  huntSubmitBlocked,
  form, 
  loading, 
  success, 
  error,
  publishedData,
  onSubmit,
  reset 
} = useAddSaasForm()

const { isMpConnecting, openMpAuth } = useMercadoPagoAuth((mrr) => {
  detectedMrr.value = mrr
  apiKey.value = 'MERCADO_PAGO_OAUTH_TOKEN'
})

watch(isOpen, (val) => {
  if (val) {
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = ''
  }
})

function dismissSuccess() {
  success.value = false
  publishedData.value = null
  reset()
}

function handleGoBack() {
  close()
  showClaimModal.value = true
}
</script>

<template>
  <!-- ═══ SUCCESS OVERLAY (independent from modal) ═══ -->
  <Transition name="backdrop">
    <div v-if="success" class="fixed inset-0 z-[90] bg-black/50 backdrop-blur-md" @click="dismissSuccess" />
  </Transition>
  <Transition name="fade">
    <div v-if="success" class="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 pointer-events-none">
      <div class="relative w-full max-w-md bg-[#0c0c10] border border-white/10 rounded-3xl overflow-hidden shadow-[0_30px_100px_rgba(0,0,0,0.8)] flex flex-col pointer-events-auto">
        <AddSaasSuccess 
          :is-update="!!form.id" 
          :published-data="publishedData"
          @close-modal="dismissSuccess"
        />
      </div>
    </div>
  </Transition>

  <!-- ═══ FORM MODAL ═══ -->
  <Transition name="backdrop">
    <div v-if="isOpen" class="fixed inset-0 z-[90] bg-black/50 backdrop-blur-md" @click="close" />
  </Transition>
  <Transition name="fade">
    <div v-if="isOpen" class="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 pointer-events-none">
      <div class="relative w-full max-w-lg bg-[#0c0c10] border border-white/10 rounded-3xl overflow-hidden shadow-[0_30px_100px_rgba(0,0,0,0.8)] flex flex-col max-h-[85vh] pointer-events-auto">
        <AddSaasHeader 
          :on-close="close" 
          :is-edit-mode="editMode"
          :show-back-button="fromClaimModal"
          :on-back="handleGoBack"
        />

        <div class="flex-1 overflow-y-auto px-8 py-6 flex flex-col gap-7 custom-scrollbar">
          <div v-if="!editMode" class="bg-white/[0.03] border border-white/5 rounded-xl p-3.5">
            <p class="text-sm font-sans font-light text-neutral-400 leading-relaxed">
              <span class="text-white font-semibold">{{ t.info.invisible }}</span> {{ t.info.verifyDesc }}
            </p>
          </div>

          <AddSaasProviderSelection v-if="!editMode" v-model="provider" />

          <AddSaasConnectionArea 
            v-if="!editMode"
            :provider="provider"
            :detected-mrr="detectedMrr"
            :is-mp-connecting="isMpConnecting"
            :open-mp-auth="openMpAuth"
            v-model:apiKey="apiKey"
          />

          <AddSaasFormFields :form="form" />
          <div v-if="source !== 'hunt' && !form.id" class="flex flex-col gap-4">
            <label class="flex items-center gap-3 cursor-pointer select-none">
              <input v-model="putInHunt" type="checkbox" class="h-4 w-4 accent-cyan-300" />
              <span class="text-xs font-medium text-neutral-300">{{ t.fields.putInHunt }}</span>
            </label>
            <label v-if="putInHunt" class="block space-y-2">
              <span class="text-xs font-medium text-neutral-300">{{ t.fields.huntTagline }}</span>
              <input v-model="huntTagline" type="text" maxlength="140" :placeholder="huntT?.tagline_placeholder" class="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white outline-none focus:border-cyan-200/50" />
              <span class="flex justify-between gap-3 text-[10px] text-neutral-500">
                <span v-if="huntTagline.trim() && !huntTaglineValid" class="text-red-400">{{ huntTaglineIssue === 'link' ? t.fields.huntTaglineLinkError : t.fields.huntTaglineError }}</span>
                <span class="ml-auto">{{ huntTagline.length }}/140</span>
              </span>
            </label>
          </div>
          <label v-if="source === 'hunt'" class="block space-y-2">
            <span class="text-xs font-medium text-neutral-300">{{ huntT?.tagline_label }}</span>
            <textarea v-model="huntTagline" minlength="10" maxlength="140" rows="3" required :placeholder="huntT?.tagline_placeholder" class="w-full resize-none rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white outline-none focus:border-cyan-200/50" />
            <span class="block text-right text-[10px] text-neutral-500">{{ huntTagline.length }}/140</span>
          </label>
          <label v-if="source === 'hunt'" class="block space-y-2">
            <span class="text-xs font-medium text-neutral-300">{{ huntT?.long_description_label }}</span>
            <textarea v-model="huntLongDescription" maxlength="2000" rows="6" :placeholder="huntT?.long_description_placeholder" class="w-full resize-y rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white outline-none focus:border-cyan-200/50" />
            <span class="block text-right text-[10px] text-neutral-500">{{ huntLongDescription.length }}/2000</span>
          </label>
        </div>

        <AddSaasFooter :loading="loading" :disabled="huntSubmitBlocked" :on-submit="onSubmit" :is-update="!!form.id" :error="error" />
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
.custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.1); border-radius: 10px; }
.custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(0, 212, 255, 0.3); }
</style>
