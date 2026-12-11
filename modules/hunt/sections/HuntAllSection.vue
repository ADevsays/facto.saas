<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowRight } from 'lucide-vue-next'
import HuntCard from '../components/HuntCard.vue'
import HuntListSkeleton from '../components/HuntListSkeleton.vue'
import FeaturedAdSlot from '~/modules/ads/components/FeaturedAdSlot.vue'
import { useHuntVote } from '../composables/useHuntVote'
import type { HuntListItem, HuntListResponse, HuntVoteValue } from '../types'
import es from '../locales/es.json'
import en from '../locales/en.json'

const props = defineProps<{ initial: HuntListResponse | null; loading?: boolean; failed?: boolean }>()

const { t } = useLanguage({ es, en })
const { pending, vote } = useHuntVote()
const items = ref<HuntListItem[]>(props.initial?.items ?? [])
const nextCursor = ref<string | null>(props.initial?.nextCursor ?? null)
const busy = ref(false)
const error = ref(Boolean(props.failed))

const IN_FEED_AD_AFTER = 4
const CARD_ACCENTS = ['#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee']
const accentFor = (index: number) => CARD_ACCENTS[index % CARD_ACCENTS.length] ?? CARD_ACCENTS[0]!
const showSkeleton = computed(() => props.loading && !items.value.length)

watch(() => props.initial, (value) => {
  if (!value) return
  items.value = value.items
  nextCursor.value = value.nextCursor
})
watch(() => props.failed, (value) => { error.value = Boolean(value) })

async function loadMore() {
  if (!nextCursor.value || busy.value) return
  busy.value = true
  error.value = false
  try {
    const next = await $fetch<HuntListResponse>('/api/hunt/list', { query: { period: 'all', cursor: nextCursor.value } })
    items.value.push(...next.items)
    nextCursor.value = next.nextCursor
  } catch {
    error.value = true
  } finally {
    busy.value = false
  }
}

async function onVote(item: HuntListItem, value: HuntVoteValue) {
  error.value = false
  try {
    await vote(item, value)
  } catch {
    error.value = true
  }
}
</script>

<template>
  <section class="min-w-0 w-full">
    <header>
      <p class="text-[11px] font-sans font-medium tracking-[0.18em] uppercase text-neutral-400">{{ t?.all_eyebrow }}</p>
      <h1 class="mt-3 sm:mt-4 font-serif text-[2.4rem] sm:text-6xl md:text-[5rem] leading-[0.98] tracking-tight text-white">{{ t?.all_title }}</h1>
      <p class="mt-4 sm:mt-5 max-w-2xl text-sm sm:text-base md:text-lg font-extralight tracking-[0.02em] text-neutral-300">{{ t?.all_description }}</p>
    </header>

    <p class="mt-8 sm:mt-10 text-sm font-sans font-extralight tracking-[0.02em] text-neutral-400">{{ t?.all_ranked }}</p>
    <div class="mt-4 border-t border-dashed border-white/10" />

    <div v-if="error" role="alert" class="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300/20 bg-rose-400/5 p-4 text-sm text-rose-200">
      <span>{{ t?.error }}</span>
      <button v-if="nextCursor" type="button" class="rounded-full border border-rose-200/20 px-4 py-1.5 text-xs hover:bg-rose-200/10" :disabled="busy" @click="loadMore">{{ t?.retry }}</button>
    </div>

    <HuntListSkeleton v-if="showSkeleton" class="mt-6 sm:mt-8" :count="6" />

    <div v-else-if="items.length" class="mt-6 sm:mt-8 space-y-[14px]" :aria-busy="busy">
      <template v-for="(item, index) in items" :key="item.entryId">
        <HuntCard :item="item" :accent="accentFor(index)" :pending="pending === item.entryId" @vote="onVote(item, $event)" />
        <FeaturedAdSlot v-if="index + 1 === Math.min(IN_FEED_AD_AFTER, items.length)" />
      </template>
      <button
        v-if="nextCursor"
        type="button"
        class="group mx-auto mt-6 flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#131316] shadow-[0_4px_12px_rgba(0,0,0,0.45)] px-6 py-3.5 text-xs font-sans text-neutral-300 transition-all duration-500 hover:border-white/25 hover:text-white disabled:opacity-50"
        :disabled="busy"
        @click="loadMore"
      >
        <span>{{ busy ? '…' : t?.load_more }}</span>
        <ArrowRight :size="12" class="transition-transform duration-300 group-hover:translate-x-0.5" />
      </button>
    </div>

    <p v-else-if="!loading && !error" class="mt-12 text-center text-sm font-extralight text-neutral-400">{{ t?.all_empty }}</p>
  </section>
</template>
