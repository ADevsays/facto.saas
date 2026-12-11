<script setup lang="ts">
import { ArrowDown, ArrowUp } from 'lucide-vue-next'
import type { HuntEntrySummary } from '../types'
import es from '../locales/es.json'
import en from '../locales/en.json'
import { predictVote } from '../utils/vote-delta'

// Voto del perfil: sigue siendo anónimo (cookie de actor). Vive junto a las acciones de la cabecera.
const props = defineProps<{ hunt: Pick<HuntEntrySummary, 'entryId' | 'score' | 'upvotes' | 'downvotes' | 'viewerVote'> }>()
const { t } = useLanguage({ es, en })
const { $posthog } = useNuxtApp()
const state = ref({ viewerVote: props.hunt.viewerVote, score: props.hunt.score, upvotes: props.hunt.upvotes, downvotes: props.hunt.downvotes })
watch(() => props.hunt, value => { state.value = { viewerVote: value.viewerVote, score: value.score, upvotes: value.upvotes, downvotes: value.downvotes } })
const busy = ref(false)
async function cast(value: 1 | -1) {
  if (busy.value) return
  busy.value = true
  const previous = { ...state.value }
  state.value = predictVote(previous, value)
  try {
    state.value = await $fetch<typeof state.value>(`/api/hunt/entries/${props.hunt.entryId}/vote`, { method: 'PUT', body: { value } }).then(r => ({ viewerVote: r.viewerVote, score: r.score, upvotes: r.upvotes, downvotes: r.downvotes }))
    $posthog?.capture('hunt_vote_changed', { entry_id: props.hunt.entryId, value })
  } catch { state.value = previous }
  finally { busy.value = false }
}
</script>

<template>
  <div class="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/20 bg-surface-dark px-1.5 py-1">
    <button type="button" :aria-label="t?.upvote" :aria-pressed="state.viewerVote === 1" :disabled="busy" class="grid size-7 place-items-center rounded-full text-neutral-300 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan disabled:opacity-50" :class="{ 'text-[#34d399]': state.viewerVote === 1 }" @click="cast(1)"><ArrowUp :size="15" aria-hidden="true" /></button>
    <span class="min-w-6 text-center font-mono text-xs tabular-nums text-white" aria-live="polite">{{ state.score }}</span>
    <button type="button" :aria-label="t?.downvote" :aria-pressed="state.viewerVote === -1" :disabled="busy" class="grid size-7 place-items-center rounded-full text-neutral-300 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan disabled:opacity-50" :class="{ 'text-rose-300': state.viewerVote === -1 }" @click="cast(-1)"><ArrowDown :size="15" aria-hidden="true" /></button>
  </div>
</template>
