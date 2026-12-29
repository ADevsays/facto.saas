<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowRight, Trophy } from 'lucide-vue-next'
import HuntCard from '../components/HuntCard.vue'
import HuntLaunchHeader from '../components/HuntLaunchHeader.vue'
import HuntListSkeleton from '../components/HuntListSkeleton.vue'
import FeaturedAdSlot from '~/modules/ads/components/FeaturedAdSlot.vue'
import { useHuntVote } from '../composables/useHuntVote'
import { useHuntVotePrompt } from '../composables/useHuntVotePrompt'
import { useHuntOwnership } from '../composables/useHuntOwnership'
import { huntVoteMessage } from '../utils/error-message'
import type { HuntListItem, HuntListResponse, HuntVoteValue } from '../types'
import es from '../locales/es.json'
import en from '../locales/en.json'

const props = defineProps<{ initial: HuntListResponse | null; loading?: boolean; failed?: boolean }>()

const { t } = useLanguage({ es, en })
const root = ref<HTMLElement | null>(null)
const { pending, vote } = useHuntVote('hunt_all')
const { isOwn } = useHuntOwnership()
const voteNotice = ref('')
const items = ref<HuntListItem[]>(props.initial?.items ?? [])
const nextCursor = ref<string | null>(props.initial?.nextCursor ?? null)
const busy = ref(false)
const error = ref(Boolean(props.failed))

const IN_FEED_AD_AFTER = 4
const CARD_ACCENTS = ['#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee']
const accentFor = (index: number) => CARD_ACCENTS[index % CARD_ACCENTS.length] ?? CARD_ACCENTS[0]!
const showSkeleton = computed(() => props.loading && !items.value.length)
useHuntVotePrompt('hunt_all', root, () => items.value.length > 0)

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
  // El dueño no vota su startup: el botón ya está desactivado; si el clic llega antes, no pasa nada.
  if (isOwn(item.saasId) || isOwn(item.slug)) return
  voteNotice.value = ''
  try {
    await vote(item, value)
  } catch (failure) {
    // El voto optimista ya se revirtió en useHuntVote; el aviso no cuenta como error de carga.
    voteNotice.value = huntVoteMessage(failure, t.value || {})
  }
}
</script>

<template>
  <section ref="root" class="min-w-0 w-full">
    <HuntLaunchHeader variant="all" />

    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2.5">
        <Trophy :size="18" class="text-[#00D4FF] shrink-0" />
        <h2 class="font-serif text-xl sm:text-2xl text-white tracking-tight">
          {{ t?.all_title }}
        </h2>
      </div>
    </div>

    <p v-if="voteNotice" role="status" class="mb-6 rounded-2xl border border-amber-300/20 bg-amber-400/5 p-4 text-sm text-amber-100">{{ voteNotice }}</p>

    <div v-if="error" role="alert" class="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300/20 bg-rose-400/5 p-4 text-sm text-rose-200">
      <span>{{ t?.error }}</span>
      <button v-if="nextCursor" type="button" class="rounded-full border border-rose-200/20 px-4 py-1.5 text-xs hover:bg-rose-200/10" :disabled="busy" @click="loadMore">{{ t?.retry }}</button>
    </div>

    <HuntListSkeleton v-if="showSkeleton" :count="6" />

    <div v-else-if="items.length" class="space-y-[14px]" :aria-busy="busy">
      <template v-for="(item, index) in items" :key="item.entryId">
        <HuntCard :item="item" :accent="accentFor(index)" :pending="pending === item.entryId" :own="isOwn(item.saasId) || isOwn(item.slug)" @vote="onVote(item, $event)" />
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
