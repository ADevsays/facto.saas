<script setup lang="ts">
import FeaturedAdSlot from '~/modules/ads/components/FeaturedAdSlot.vue'
import HuntListSkeleton from '../components/HuntListSkeleton.vue'
import HuntLaunchHeader from '../components/HuntLaunchHeader.vue'
import HuntWeekPicker from '../components/HuntWeekPicker.vue'
import { bogotaDate, mondayOf } from '../utils/week'
import type { HuntListItem, HuntListResponse, HuntVoteValue } from '../types'
import HuntCard from '../components/HuntCard.vue'
import { useHuntVote } from '../composables/useHuntVote'
import { useHuntVotePrompt } from '../composables/useHuntVotePrompt'
import { useHuntOwnership } from '../composables/useHuntOwnership'
import { huntVoteMessage } from '../utils/error-message'
import { useHuntViewerVotes } from '../composables/useHuntViewerVotes'
import { ArrowRight, CalendarDays } from 'lucide-vue-next'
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
const root = ref<HTMLElement | null>(null)
const { pending, vote } = useHuntVote('hunt_today')
const { isOwn } = useHuntOwnership()
const { applyViewerVotes, known } = useHuntViewerVotes()
const { $posthog } = useNuxtApp()
useHuntVotePrompt('hunt_today', root, () => list.value.items.length > 0)

const IN_FEED_AD_AFTER = 4
const CARD_ACCENTS = ['#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee']
const accentFor = (index: number) => CARD_ACCENTS[index % CARD_ACCENTS.length] ?? CARD_ACCENTS[0]!

const currentWeekStart = mondayOf(bogotaDate())
const firstWeekStart = computed(() => props.firstLaunchDate ? mondayOf(props.firstLaunchDate) : null)
const showSkeleton = computed(() => props.loading && !list.value.items.length)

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

async function onVote(item: HuntListItem, value: HuntVoteValue) {
  // El dueño no vota su startup: el botón ya está desactivado; si el clic llega antes, no pasa nada.
  if (isOwn(item.saasId) || isOwn(item.slug)) return
  voteNotice.value = ''
  try {
    await vote(item, value)
  } catch (failure) {
    // El voto optimista ya se revirtió en useHuntVote; el fallo del voto solo muestra el aviso.
    voteNotice.value = huntVoteMessage(failure, t.value || {})
    return
  }
  // Recargar la lista tras un voto correcto: su fallo (retryList) es de carga, no de voto.
  await retryList()
}
</script>

<template>
  <div ref="root" class="w-full">
    <section class="min-w-0 w-full">
      <HuntLaunchHeader />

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
          <HuntCard :item="item" :accent="accentFor(index)" :pending="pending === item.entryId" :own="isOwn(item.saasId) || isOwn(item.slug)" @vote="onVote(item, $event)" />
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
