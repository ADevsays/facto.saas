<script setup lang="ts">
import FeaturedAdSlot from '~/modules/ads/components/FeaturedAdSlot.vue'
import HuntListSkeleton from '../components/HuntListSkeleton.vue'
import HuntWeekPicker from '../components/HuntWeekPicker.vue'
import { bogotaDate, mondayOf } from '../utils/week'
import type { HuntListItem, HuntListResponse, HuntVoteValue } from '../types'
import HuntCard from '../components/HuntCard.vue'
import { useHuntVote } from '../composables/useHuntVote'
import { useHuntViewerVotes } from '../composables/useHuntViewerVotes'
import { useAddSaasModal } from '~/composables/useAddSaasModal'
import { ArrowRight, CalendarDays, CircleCheck, Link2, Search, Users } from 'lucide-vue-next'
import es from '../locales/es.json'
import en from '../locales/en.json'

const props = defineProps<{ initial: HuntListResponse | null; loading?: boolean; failed?: boolean; firstLaunchDate?: string | null }>()
const { t } = useLanguage({ es, en })
const localePath = useLocalePath()
const EMPTY_LIST: HuntListResponse = { items: [], period: 'today', rankingDate: null, isFallbackDate: false, nextCursor: null }
const list = ref<HuntListResponse>(props.initial ?? EMPTY_LIST)
const busy = ref(false)
const error = ref(Boolean(props.failed))
const voteNotice = ref('')
const launchInput = ref('')
const { pending, vote } = useHuntVote()
const { applyViewerVotes, known } = useHuntViewerVotes()
const { open: openAddSaasModal } = useAddSaasModal()
const { $posthog } = useNuxtApp()

const IN_FEED_AD_AFTER = 4
const CARD_ACCENTS = ['#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee']
const accentFor = (index: number) => CARD_ACCENTS[index % CARD_ACCENTS.length] ?? CARD_ACCENTS[0]!
const TELEGRAM_URL = 'https://t.me/factosaas'

const currentWeekStart = mondayOf(bogotaDate())
const firstWeekStart = computed(() => props.firstLaunchDate ? mondayOf(props.firstLaunchDate) : null)
const showSkeleton = computed(() => props.loading && !list.value.items.length)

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

watch(() => props.initial, (value) => {
  if (value) list.value = value
})
// Votos hechos en la home (u otra vista) se aplican aquí sin recargar.
applyViewerVotes(list.value.items)
watch(known, () => applyViewerVotes(list.value.items))
watch(() => props.failed, (value) => { error.value = Boolean(value) })

onMounted(() => {
  $posthog?.capture('hunt_viewed', { period: list.value.period })
})

async function loadMore() {
  if (!list.value.nextCursor || busy.value) return
  busy.value = true
  try {
    const next = await $fetch<HuntListResponse>('/api/hunt/list', { query: { period: list.value.period, cursor: list.value.nextCursor } })
    applyViewerVotes(next.items)
    list.value.items.push(...next.items)
    list.value.nextCursor = next.nextCursor
  } catch {
    error.value = true
  } finally {
    busy.value = false
  }
}

async function retryList() {
  if (busy.value) return
  busy.value = true
  error.value = false
  try {
    list.value = await $fetch<HuntListResponse>('/api/hunt/list', { query: { period: 'today' } })
    applyViewerVotes(list.value.items)
  } catch {
    error.value = true
  } finally {
    busy.value = false
  }
}

function isAlreadyVoted(failure: unknown) {
  const e = failure as { data?: { code?: string; data?: { code?: string } } } | null
  return (e?.data?.data?.code || e?.data?.code) === 'already_voted'
}

async function onVote(item: HuntListItem, value: HuntVoteValue) {
  voteNotice.value = ''
  try {
    await vote(item, value)
    await retryList()
  } catch (failure) {
    // El voto optimista ya se revirtió en useHuntVote; aquí solo se explica el motivo.
    if (isAlreadyVoted(failure)) {
      voteNotice.value = t.value?.vote_already_voted || ''
      return
    }
    error.value = true
  }
}
</script>

<template>
  <div class="w-full">
    <section class="min-w-0 w-full">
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
          {{ t?.headline_top }}
          <span class="facto-effect ml-2">{{ t?.headline_accent }}</span>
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

      <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <CalendarDays :size="18" class="text-[#00D4FF] shrink-0" />
          <h2 class="font-serif text-xl sm:text-2xl text-white tracking-tight">
            {{ t?.feed_section_title }}
          </h2>
        </div>
        <div class="flex items-center gap-2">
          <HuntWeekPicker :current-week-start="currentWeekStart" :first-week-start="firstWeekStart" />
          <NuxtLink
          :to="localePath('/hunt/all')"
          class="group inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#131316] px-3.5 py-2 text-xs shadow-[0_4px_12px_rgba(0,0,0,0.45)] font-sans text-neutral-300 transition-colors duration-500 hover:border-white/25 hover:text-white"
        >
          <span>{{ t?.view_all }}</span>
          <ArrowRight :size="12" class="transition-transform duration-300 group-hover:translate-x-0.5" />
          </NuxtLink>
        </div>
      </div>

      <div v-if="error" role="alert" class="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300/20 bg-rose-400/5 p-4 text-sm text-rose-200">
        <span>{{ t?.error }}</span>
        <button type="button" class="rounded-full border border-rose-200/20 px-4 py-1.5 text-xs hover:bg-rose-200/10" :disabled="busy" @click="retryList">{{ t?.retry }}</button>
      </div>

      <p v-if="voteNotice" role="status" class="mb-6 rounded-2xl border border-amber-300/20 bg-amber-400/5 p-4 text-sm text-amber-100">{{ voteNotice }}</p>

      <HuntListSkeleton v-if="showSkeleton" :count="5" />

      <div v-else-if="list.items.length" class="space-y-[14px]" :aria-busy="busy">
        <template v-for="(item, index) in list.items" :key="item.entryId">
          <HuntCard :item="item" :accent="accentFor(index)" :pending="pending === item.entryId" @vote="onVote(item, $event)" />
          <FeaturedAdSlot v-if="index + 1 === Math.min(IN_FEED_AD_AFTER, list.items.length)" />
        </template>

        <button
          v-if="list.nextCursor"
          type="button"
          class="group mx-auto mt-6 flex items-center gap-2 rounded-xl border border-white/10 bg-[#131316] shadow-[0_4px_12px_rgba(0,0,0,0.45)] px-6 py-3 text-xs font-sans text-neutral-300 transition-all duration-500 hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="busy"
          @click="loadMore"
        >
          <span>{{ t?.load_more }}</span>
          <ArrowRight :size="12" class="transition-transform duration-300 group-hover:translate-x-0.5" />
        </button>
      </div>

      <p v-else-if="!busy && !error" class="rounded-3xl border border-white/10 bg-[#131316] p-10 sm:p-14 text-center text-sm font-extralight tracking-[0.04em] text-neutral-400">
        {{ t?.empty }}
      </p>
    </section>
  </div>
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
