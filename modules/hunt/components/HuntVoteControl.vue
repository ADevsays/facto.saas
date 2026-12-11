<script setup lang="ts">
import { ArrowUp } from 'lucide-vue-next'
import type { HuntListItem, HuntVoteValue } from '../types'
import es from '../locales/es.json'
import en from '../locales/en.json'

const props = defineProps<{ item: HuntListItem; pending?: boolean }>()
const emit = defineEmits<{ vote: [value: HuntVoteValue] }>()
const { t } = useLanguage({ es, en })
</script>

<template>
  <button
    type="button"
    class="group flex flex-col items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-xl border bg-[#030305] shadow-[0_4px_12px_rgba(0,0,0,0.45)] transition-all duration-500 select-none shrink-0"
    :class="props.item.viewerVote === 1
      ? 'vote--on'
      : 'border-white/10 text-neutral-300 hover:border-white/25 hover:text-white'"
    :aria-label="t?.upvote"
    :aria-pressed="item.viewerVote === 1"
    :disabled="pending"
    @click.stop="emit('vote', 1)"
  >
    <ArrowUp :size="14" :stroke-width="2.2" class="transition-transform duration-300 group-hover:-translate-y-0.5" />
    <span class="text-xs font-semibold tabular-nums mt-1 leading-none">
      {{ item.score }}
    </span>
  </button>
</template>

<style scoped>
.vote--on {
  border-color: var(--card-accent, #fbbf24);
  background: color-mix(in srgb, var(--card-accent, #fbbf24) 10%, transparent);
  color: var(--card-accent, #fbbf24);
  box-shadow: 0 0 20px color-mix(in srgb, var(--card-accent, #fbbf24) 25%, transparent);
}
</style>
