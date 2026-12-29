<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import HuntCard from '../components/HuntCard.vue'
import HuntListSkeleton from '../components/HuntListSkeleton.vue'
import FeaturedAdSlot from '~/modules/ads/components/FeaturedAdSlot.vue'
import { useHuntVote } from '../composables/useHuntVote'
import { useHuntVotePrompt } from '../composables/useHuntVotePrompt'
import { useHuntOwnership } from '../composables/useHuntOwnership'
import { huntVoteMessage } from '../utils/error-message'
import type { HuntListItem, HuntListResponse, HuntVoteValue } from '../types'
import es from '../locales/es.json'
import en from '../locales/en.json'
import { addDays, isoWeekYear, lastWeekStarts, launchWeekNumber } from '../utils/week'

const props = defineProps<{ initial: HuntListResponse | null; loading?: boolean; failed?: boolean; weekStart: string; currentWeekStart: string; firstWeekStart?: string | null }>()

const { t, locale } = useLanguage({ es, en })
const localePath = useLocalePath()
const root = ref<HTMLElement | null>(null)
const { pending, vote } = useHuntVote('hunt_week')
const { isOwn } = useHuntOwnership()
const voteNotice = ref('')
const items = ref<HuntListItem[]>(props.initial?.items ?? [])
const failed = ref(Boolean(props.failed))
const showSkeleton = computed(() => props.loading && !items.value.length)
useHuntVotePrompt('hunt_week', root, () => items.value.length > 0)
const firstMonday = computed(() => props.firstWeekStart || props.currentWeekStart)

const IN_FEED_AD_AFTER = 4
const CARD_ACCENTS = ['#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee']
const accentFor = (index: number) => CARD_ACCENTS[index % CARD_ACCENTS.length] ?? CARD_ACCENTS[0]!

const weekEnd = computed(() => addDays(props.weekStart, 6))
// La semana del primer lanzamiento es la semana 1 (no el número ISO del año).
const weekNumber = computed(() => launchWeekNumber(props.weekStart, firstMonday.value))
const weekYear = computed(() => isoWeekYear(props.weekStart))
const weeks = computed(() => lastWeekStarts(props.currentWeekStart, 7)
  .filter(start => start >= firstMonday.value)
  .map(start => ({ start, number: launchWeekNumber(start, firstMonday.value) })))
const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value === 'en' ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }))

const titleLabel = computed(() => (t.value?.week_title ?? '').replace('{week}', String(weekNumber.value)).replace('{year}', String(weekYear.value)))
const rangeLabel = computed(() => (t.value?.week_range ?? '')
  .replace('{start}', dateFormat.value.format(new Date(`${props.weekStart}T12:00:00Z`)))
  .replace('{end}', dateFormat.value.format(new Date(`${weekEnd.value}T12:00:00Z`))))
const pillLabel = (number: number) => (t.value?.week_pill ?? '').replace('{week}', String(number))

watch(() => props.initial, (value) => {
  items.value = value?.items ?? items.value
})
watch(() => props.failed, (value) => { failed.value = Boolean(value) })

async function reload() {
  const response = await $fetch<HuntListResponse>('/api/hunt/list', { query: { period: 'week', start: props.weekStart, limit: 50 } })
  items.value = response.items
}

async function onVote(item: HuntListItem, value: HuntVoteValue) {
  // El dueño no vota su startup: el botón ya está desactivado; si el clic llega antes, no pasa nada.
  if (isOwn(item.saasId) || isOwn(item.slug)) return
  failed.value = false
  voteNotice.value = ''
  try {
    await vote(item, value)
  } catch (failure) {
    // Fallo del voto: aviso propio; no se marca como error de carga de la semana.
    voteNotice.value = huntVoteMessage(failure, t.value || {})
    return
  }
  try {
    await reload()
  } catch {
    failed.value = true
  }
}
</script>

<template>
  <section ref="root" class="min-w-0 w-full">
    <header>
      <p class="text-[11px] font-sans font-medium tracking-[0.18em] uppercase text-neutral-400">{{ t?.week_eyebrow }}</p>
      <h1 class="mt-3 sm:mt-4 font-serif text-[2.4rem] sm:text-6xl md:text-[5rem] leading-[0.95] tracking-tight text-white">{{ titleLabel }}</h1>
      <p class="mt-5 max-w-2xl text-base md:text-lg font-extralight tracking-[0.02em] text-neutral-300">{{ rangeLabel }}</p>
    </header>

    <nav v-if="weeks.length" :aria-label="t?.week_nav" class="mt-8 sm:mt-10 -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <NuxtLink
        v-for="week in weeks"
        :key="week.start"
        :to="localePath({ path: '/hunt/week', query: { start: week.start } })"
        :aria-current="week.start === weekStart ? 'page' : undefined"
        class="inline-flex shrink-0 snap-start items-center rounded-full border px-4 py-2.5 sm:py-2 font-sans text-xs tracking-[0.04em] transition-all duration-500"
        :class="week.start === weekStart ? 'border-white bg-white text-black font-semibold' : 'border-dashed border-white/15 text-neutral-400 hover:border-white/30 hover:text-white'"
      >
        {{ pillLabel(week.number) }}
      </NuxtLink>
    </nav>

    <p class="mt-6 text-sm font-sans font-extralight tracking-[0.02em] text-neutral-400">{{ t?.week_ranked }}</p>
    <div class="mt-4 border-t border-dashed border-white/10" />

    <p v-if="voteNotice" role="status" class="mt-6 rounded-2xl border border-amber-300/20 bg-amber-400/5 p-4 text-sm text-amber-100">{{ voteNotice }}</p>

    <HuntListSkeleton v-if="showSkeleton" class="mt-6 sm:mt-8" :count="6" />

    <ol v-else-if="items.length" class="mt-6 sm:mt-8 space-y-[14px]">
      <li v-for="(item, index) in items" :key="item.entryId">
        <HuntCard :item="item" :accent="accentFor(index)" :pending="pending === item.entryId" :own="isOwn(item.saasId) || isOwn(item.slug)" @vote="onVote(item, $event)" />
        <FeaturedAdSlot v-if="index + 1 === Math.min(IN_FEED_AD_AFTER, items.length)" class="mt-[14px]" />
      </li>
    </ol>
    <p v-else-if="!loading" class="mt-12 text-center text-sm font-extralight text-neutral-400">{{ t?.week_empty }}</p>
    <p v-if="failed" role="alert" class="mt-6 text-sm text-rose-300">{{ t?.error }}</p>
  </section>
</template>
