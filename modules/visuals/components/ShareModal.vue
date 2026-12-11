<script setup lang="ts">
import { useShareModal } from '../composables/useShareModal'
import { computed, ref, watch } from 'vue'

import es from '../locales/es.json'
import en from '../locales/en.json'

const { t } = useLanguage({ es, en })
const { isOpen, closeShare, saasData } = useShareModal()

const shareUrl = computed(() => saasData.value?.url || '')
const shareText = computed(() => saasData.value?.shareText || '')
const encodedUrl = computed(() => encodeURIComponent(shareUrl.value))
const encodedText = computed(() => encodeURIComponent(shareText.value))
const copied = ref(false)
const ogLoaded = ref(false)
const ogError = ref(false)

watch(() => saasData.value?.slug, () => {
  ogLoaded.value = false
  ogError.value = false
})

const networks = computed(() => [
  {
    id: 'x',
    name: 'X',
    icon: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
    url: `https://x.com/intent/tweet?text=${encodedText.value}&url=${encodedUrl.value}`
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    icon: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
    url: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl.value}`
  },
  {
    id: 'facebook',
    name: 'Facebook',
    icon: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.469h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.469h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z',
    url: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl.value}`
  }
])

async function copyShareLink() {
  try {
    await navigator.clipboard.writeText(shareUrl.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {}
}
</script>

<template>
  <Teleport to="body">
    <Transition name="backdrop-fade">
      <div
        v-if="isOpen && saasData"
        class="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-black/55 backdrop-blur-md"
        @click.self="closeShare"
      >
        <Transition name="modal-scale" appear>
          <div
            class="w-full max-w-[460px] rounded-3xl overflow-hidden relative p-7 sm:p-9 flex flex-col gap-6 my-auto bg-[#030305] border border-white/10 shadow-[0_30px_60px_-15px_rgba(0,0,0,0.85)]"
          >
            <!-- Header -->
            <div class="flex items-start justify-between">
              <div>
                <h3 class="text-white font-serif font-normal text-2xl sm:text-3xl tracking-tight leading-none">
                  {{ saasData.name }}
                </h3>
                <p class="text-xs text-neutral-400 font-extralight tracking-[0.06em] mt-2">
                  {{ t.share_achievement.subtitle }}
                </p>
              </div>
              <button 
                @click="closeShare" 
                class="text-neutral-500 hover:text-white p-1.5 rounded-xl hover:bg-white/5 transition-colors -mr-1 -mt-1 cursor-pointer"
                :aria-label="t.share_achievement.close_modal"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>

            <!-- OG Image Preview (Replaces Billed/Visits Card) -->
            <div v-if="saasData.slug" class="w-full aspect-[1200/630] rounded-2xl overflow-hidden border border-white/10 bg-surface-elevated relative">
              <div v-if="!ogLoaded" class="absolute inset-0 flex flex-col items-center justify-center bg-surface-elevated animate-pulse gap-3">
                <div class="w-12 h-12 rounded-2xl bg-white/10"></div>
                <div class="h-5 w-40 rounded-full bg-white/10"></div>
              </div>
              <img
                v-show="!ogError"
                :src="`/__og-image__/image/saas/${saasData.slug}/og.png`"
                class="w-full h-full object-cover relative z-10 transition-opacity duration-500"
                :class="ogLoaded ? 'opacity-100' : 'opacity-0'"
                @load="ogLoaded = true"
                @error="ogError = true"
                :alt="saasData.name"
              />
            </div>

            <!-- Social Share Buttons (Uniform Row, No Preselected Button) -->
            <div class="grid grid-cols-3 gap-3">
              <a
                v-for="net in networks"
                :key="net.id"
                :href="net.url"
                target="_blank"
                rel="noopener noreferrer"
                class="flex items-center justify-center gap-2 font-sans font-semibold text-xs tracking-wider py-3.5 px-3 rounded-xl bg-surface-elevated hover:bg-white text-white hover:text-black border border-white/15 hover:border-white transition-all duration-300 hover:scale-[1.02] hover:shadow-[0_0_20px_rgba(255,255,255,0.3),0_0_30px_rgba(0,212,255,0.2)]"
              >
                <svg class="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24">
                  <path :d="net.icon" />
                </svg>
                <span>{{ net.name }}</span>
              </a>
            </div>

            <!-- Compact Copy Link Row -->
            <button
              type="button"
              @click="copyShareLink"
              class="w-full flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-surface-elevated border border-white/10 hover:border-white/25 transition-colors text-xs cursor-pointer"
            >
              <span class="font-mono text-neutral-300 truncate">factosaas.com/saas/{{ saasData.slug }}</span>
              <span class="font-mono text-[11px] font-semibold shrink-0" :class="copied ? 'text-[#00D4FF]' : 'text-white'">
                {{ copied ? t.share_achievement.copied : 'Copiar' }}
              </span>
            </button>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.backdrop-fade-enter-active,
.backdrop-fade-leave-active {
  transition: opacity 0.3s ease;
}
.backdrop-fade-enter-from,
.backdrop-fade-leave-to {
  opacity: 0;
}

.modal-scale-enter-active {
  transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1);
}
.modal-scale-leave-active {
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}
.modal-scale-enter-from,
.modal-scale-leave-to {
  opacity: 0;
  transform: scale(0.96) translateY(12px);
}
</style>
