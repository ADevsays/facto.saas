<script setup lang="ts">
import { ArrowDown, ArrowUp } from 'lucide-vue-next'
import type { HuntEntrySummary } from '../types'
import es from '../locales/es.json'
import en from '../locales/en.json'
import { useHuntVote } from '../composables/useHuntVote'
import { useHuntVotePrompt } from '../composables/useHuntVotePrompt'
import { useHuntViewerVotes } from '../composables/useHuntViewerVotes'
import { useHuntOwnership } from '../composables/useHuntOwnership'
import { huntVoteMessage } from '../utils/error-message'

// Voto del perfil: sigue siendo anónimo (cookie de actor). Vive junto a las acciones de la cabecera.
// slug: si coincide con una startup del visitante, los botones quedan desactivados sin mensaje.
const props = defineProps<{ hunt: Pick<HuntEntrySummary, 'entryId' | 'score' | 'upvotes' | 'downvotes' | 'viewerVote'>; slug?: string }>()
const { t } = useLanguage({ es, en })
const root = ref<HTMLElement | null>(null)
const { pending, vote } = useHuntVote('profile')
const { known } = useHuntViewerVotes()
const { isOwn } = useHuntOwnership()
const own = computed(() => isOwn(props.slug))
useHuntVotePrompt('profile', root)

// Estado local: parte de props.hunt; si el voto compartido ya es conocido para esta entrada, ese gana.
function stateFromProps() {
  const source = known.value[props.hunt.entryId] ?? props.hunt
  return { entryId: props.hunt.entryId, viewerVote: source.viewerVote, score: source.score, upvotes: source.upvotes, downvotes: source.downvotes }
}
const state = ref(stateFromProps())
watch(() => [props.hunt, known.value[props.hunt.entryId]] as const, () => { state.value = stateFromProps() })

const busy = computed(() => pending.value !== null)
const failure = ref('')

async function cast(value: 1 | -1) {
  if (own.value) return
  failure.value = ''
  try {
    await vote(state.value, value)
  } catch (error) {
    // El voto optimista ya se revirtió en useHuntVote; aquí solo se explica el motivo.
    failure.value = huntVoteMessage(error, t.value || {})
  }
}
</script>

<template>
  <div ref="root" class="flex min-w-0 max-w-full shrink-0 flex-col items-start gap-1">
    <div data-hunt-vote class="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/20 bg-surface-dark px-1.5 py-1" :class="{ 'opacity-40': own }">
      <button type="button" :aria-label="t?.upvote" :aria-pressed="state.viewerVote === 1" :disabled="busy || own" class="grid size-9 place-items-center rounded-full text-neutral-300 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan disabled:opacity-50" :class="[{ 'text-[#34d399]': state.viewerVote === 1 }, own ? 'cursor-not-allowed' : 'hover:text-white']" @click="cast(1)"><ArrowUp :size="15" aria-hidden="true" /></button>
      <span class="min-w-6 text-center font-mono text-xs tabular-nums text-white" aria-live="polite">{{ state.score }}</span>
      <button type="button" :aria-label="t?.downvote" :aria-pressed="state.viewerVote === -1" :disabled="busy || own" class="grid size-9 place-items-center rounded-full text-neutral-300 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan disabled:opacity-50" :class="[{ 'text-rose-300': state.viewerVote === -1 }, own ? 'cursor-not-allowed' : 'hover:text-white']" @click="cast(-1)"><ArrowDown :size="15" aria-hidden="true" /></button>
    </div>
    <p v-if="failure" role="status" class="max-w-xs text-xs text-amber-100 break-words">{{ failure }}</p>
  </div>
</template>
