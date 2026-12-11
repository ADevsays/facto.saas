<script setup lang="ts">
import { Star } from 'lucide-vue-next'
import es from '../locales/es.json'
import en from '../locales/en.json'

// Solo el promedio general: cinco estrellas pintadas según la nota (con relleno parcial) + "4.3 · 12 valoraciones". No es un selector.
const props = defineProps<{ ratingAverage: number | null; ratingCount: number }>()
const { t } = useLanguage({ es, en })
const text = computed(() => {
  if (props.ratingAverage === null || !props.ratingCount) return t.value?.rating_empty || ''
  const template = props.ratingCount === 1 ? t.value?.rating_summary_one : t.value?.rating_summary
  return (template || '').replace('{average}', props.ratingAverage.toFixed(1)).replace('{count}', String(props.ratingCount))
})
const fills = computed(() => {
  const average = props.ratingAverage ?? 0
  return [0, 1, 2, 3, 4].map(index => Math.round(Math.min(Math.max(average - index, 0), 1) * 100))
})
</script>

<template>
  <p class="flex items-center gap-2 text-sm text-neutral-400" role="status">
    <span class="flex items-center gap-0.5" aria-hidden="true">
      <span v-for="(fill, index) in fills" :key="index" class="relative inline-flex h-4 w-4">
        <Star :size="16" class="text-white/20" />
        <span class="absolute inset-y-0 left-0 overflow-hidden" :style="{ width: `${fill}%` }"><Star :size="16" class="fill-amber-300 text-amber-300" /></span>
      </span>
    </span>
    <span class="tabular-nums">{{ text }}</span>
  </p>
</template>
