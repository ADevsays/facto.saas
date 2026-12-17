<script setup lang="ts">
import { ArrowRight, CircleCheck, Link2, Search, Users } from 'lucide-vue-next'
import { useAddSaasModal } from '~/composables/useAddSaasModal'
import es from '../locales/es.json'
import en from '../locales/en.json'

const TELEGRAM_URL = 'https://t.me/factosaas'
const { t } = useLanguage({ es, en })
const props = withDefaults(defineProps<{ variant?: 'week' | 'all' }>(), { variant: 'week' })
const headlineTop = computed(() => props.variant === 'all' ? t.value?.all_headline_top : t.value?.headline_top)
const headlineAccent = computed(() => props.variant === 'all' ? t.value?.all_headline_accent : t.value?.headline_accent)
const launchInput = ref('')
const { open: openAddSaasModal } = useAddSaasModal()

function launchStartup() {
  const raw = launchInput.value.trim()
  if (!raw) {
    openAddSaasModal(undefined, false, false, 'hunt')
    return
  }

  const looksLikeUrl = /^https?:\/\//i.test(raw) || (!raw.includes(' ') && raw.includes('.'))
  if (looksLikeUrl) {
    const normalizedUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
    openAddSaasModal({ websiteUrl: normalizedUrl }, false, false, 'hunt')
  } else {
    openAddSaasModal({ name: raw }, false, false, 'hunt')
  }
}
</script>

<template>
<header class="mb-10 sm:mb-14">
  <a
    :href="TELEGRAM_URL"
    target="_blank"
    rel="noopener noreferrer"
    class="inline-flex items-center gap-2.5 rounded-full border border-white/10 bg-[#131316] px-4 py-1.5 text-xs text-neutral-300 transition-all duration-500 hover:border-[#00D4FF]/50 hover:text-white"
  >
    <Users :size="14" class="text-[#00D4FF] shrink-0" />
    <span>{{ t?.community_link }}</span>
    <ArrowRight :size="13" class="text-neutral-400 shrink-0" />
  </a>

  <h1 class="mt-6 sm:mt-7 font-serif text-[1.9rem] sm:text-4xl lg:text-[2.45rem] xl:text-[2.75rem] leading-[1.1] tracking-tight font-semibold text-white lg:whitespace-nowrap">
    {{ headlineTop }}
    <span class="facto-effect ml-2">{{ headlineAccent }}</span>
  </h1>

  <p class="mt-5 font-sans font-extralight text-sm sm:text-base text-neutral-400 max-w-2xl leading-relaxed tracking-[0.02em]">
    {{ t?.subtitle }}
  </p>

  <form
    class="mt-6 sm:mt-8 w-full lg:w-[80%] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 rounded-2xl border border-[#00D4FF]/60 bg-surface-home-card backdrop-blur-sm p-2.5 sm:p-2.5 shadow-[0_0_24px_rgba(0,212,255,0.18)] transition-all duration-500 focus-within:border-[#00D4FF] focus-within:shadow-[0_0_32px_rgba(0,212,255,0.3)]"
    @submit.prevent="launchStartup"
  >
    <input
      v-model="launchInput"
      type="text"
      :placeholder="t?.launch_input_placeholder"
      class="min-w-0 flex-1 bg-transparent px-3 sm:px-4 py-3 sm:py-2 text-base text-white placeholder:text-neutral-500 focus:outline-none"
    >
    <button
      type="submit"
      class="group inline-flex items-center justify-center gap-2 rounded-xl bg-white px-6 py-3.5 sm:py-2.5 text-xs shadow-[0_4px_12px_rgba(0,0,0,0.45)] font-bold tracking-wide text-black transition-all duration-500 hover:shadow-[0_0_15px_rgba(255,255,255,0.5),0_0_25px_rgba(0,212,255,0.35)] shrink-0 whitespace-nowrap"
    >
      <span>{{ t?.launch_input_cta }}</span>
      <ArrowRight :size="14" class="transition-transform duration-300 group-hover:translate-x-0.5" />
    </button>
  </form>

  <div class="mt-5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-6 gap-y-2.5">
    <span class="inline-flex items-center gap-2 text-xs font-sans text-neutral-300">
      <CircleCheck :size="14" class="text-[#00D4FF] shrink-0" />
      <span>{{ t?.launch_pill_free }}</span>
    </span>
    <span class="inline-flex items-center gap-2 text-xs font-sans text-neutral-300">
      <Link2 :size="14" class="text-[#00D4FF] shrink-0" />
      <span>{{ t?.launch_pill_backlink }}</span>
    </span>
    <span class="inline-flex items-center gap-2 text-xs font-sans text-neutral-300">
      <Search :size="14" class="text-[#00D4FF] shrink-0" />
      <span>{{ t?.launch_pill_discovery }}</span>
    </span>
  </div>
</header>
</template>

<style scoped>
.facto-effect {
  background: linear-gradient(120deg, rgba(255,255,255,0) 30%, rgba(255,255,255,0.8) 50%, rgba(255,255,255,0) 70%);
  background-size: 200% auto;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: rgba(0, 212, 255, 0.35);
  filter: drop-shadow(0 0 15px rgba(0, 212, 255, 0.4));
  animation: shine 12s ease-in-out infinite;
  display: inline-block;
}

@keyframes shine {
  0%   { background-position: -100% 0; }
  100% { background-position: 100% 0; }
}
</style>
