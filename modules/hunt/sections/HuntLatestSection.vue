<script setup lang="ts">
import { CalendarDays } from 'lucide-vue-next'
import HuntCard from '../components/HuntCard.vue'
import { isHuntAlreadyVoted, useHuntVote } from '../composables/useHuntVote'
import { useHuntViewerVotes } from '../composables/useHuntViewerVotes'
import type { HuntListItem, HuntVoteValue } from '../types'
import es from '../locales/es.json'
import en from '../locales/en.json'

// Home: últimos lanzamientos de Hunt, con las mismas cards que /hunt. /api/hunt/latest es una petición cacheable
// en el CDN (igual para todos, sin voto propio); solo en el navegador se pide /api/hunt/my-votes (una vez por carga)
// para poner el voto propio y los contadores frescos. Si Hunt está apagado o no hay lanzamientos, no se pinta.
const config = useRuntimeConfig()
const { t } = useLanguage({ es, en })
const { pending, vote } = useHuntVote()
const { applyViewerVotes, known } = useHuntViewerVotes()
const voteNotice = ref('')
const CARD_ACCENTS = ['#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee']
const accentFor = (index: number) => CARD_ACCENTS[index % CARD_ACCENTS.length] ?? CARD_ACCENTS[0]!
const { data } = config.public.huntEnabled
  ? useLazyFetch<{ items: HuntListItem[] }>('/api/hunt/latest', { key: 'hunt-latest-home', server: false })
  : { data: ref<{ items: HuntListItem[] } | null>(null) }
const items = computed(() => data.value?.items ?? [])

interface HuntMyVotesResponse {
  votes: Record<string, -1 | 1>
  counters: Record<string, { score: number; upvotes: number; downvotes: number }>
}

// Una sola petición por carga de la lista; las entradas que se están votando ahora no se pisan.
async function loadViewerState(list: HuntListItem[] | undefined) {
  if (!list?.length) return
  try {
    const ids = list.map(item => item.entryId).join(',')
    const fresh = await $fetch<HuntMyVotesResponse>('/api/hunt/my-votes', { query: { ids } })
    for (const item of list) {
      if (pending.value === item.entryId) continue
      const counters = fresh.counters[item.entryId]
      item.viewerVote = fresh.votes[item.entryId] ?? 0
      if (counters) Object.assign(item, { score: counters.score, upvotes: counters.upvotes, downvotes: counters.downvotes })
    }
    applyViewerVotes(list)
  } catch {
    // Sin estado propio la lista se queda con los datos de /latest (voto 0 y contadores cacheados).
  }
}

watch(() => data.value?.items, loadViewerState, { immediate: true })
watch(known, () => applyViewerVotes(items.value))

async function onVote(item: HuntListItem, value: HuntVoteValue) {
  voteNotice.value = ''
  try {
    await vote(item, value)
  } catch (failure) {
    // El voto optimista ya se revirtió en useHuntVote; aquí solo se explica el motivo.
    if (isHuntAlreadyVoted(failure)) {
      voteNotice.value = t?.vote_already_voted || ''
    }
  }
}
</script>

<template>
  <section v-if="items.length" class="w-full min-w-0 pb-12" data-hunt-latest>
    <div class="mb-5 flex items-center gap-2.5">
      <CalendarDays :size="18" class="text-[#00D4FF] shrink-0" />
      <h2 class="font-serif text-xl sm:text-2xl text-white tracking-tight">{{ t?.latest_title }}</h2>
    </div>
    <div class="space-y-[14px]">
      <HuntCard v-for="(item, index) in items" :key="item.entryId" :item="item" :accent="accentFor(index)" :pending="pending === item.entryId" @vote="onVote(item, $event)" />
    </div>
    <p v-if="voteNotice" role="status" class="mt-6 rounded-2xl border border-amber-300/20 bg-amber-400/5 p-4 text-sm text-amber-100">{{ voteNotice }}</p>
  </section>
</template>
