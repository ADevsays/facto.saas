<script setup lang="ts">
import { Star } from 'lucide-vue-next'
import es from '../locales/es.json'
import en from '../locales/en.json'

// Selector de estrellas 1–5 (opcional). Operable con teclado: flechas, Inicio/Fin; Escape o la X lo borran.
const props = defineProps<{ modelValue: number | null; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>()
const { t } = useLanguage({ es, en })
const hover = ref<number | null>(null)
const shown = computed(() => hover.value ?? props.modelValue ?? 0)
const label = (value: number) => (t.value?.composer_star || '{value}').replace('{value}', String(value))

function select(value: number) { emit('update:modelValue', props.modelValue === value ? null : value) }
function onKeydown(event: KeyboardEvent, value: number) {
  const target = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? Math.max(1, (props.modelValue ?? value) - 1)
    : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? Math.min(5, (props.modelValue ?? value - 1) + 1)
    : event.key === 'Home' ? 1 : event.key === 'End' ? 5 : null
  if (target === null) return
  event.preventDefault()
  emit('update:modelValue', target)
  nextTick(() => (event.currentTarget as HTMLElement | null)?.parentElement?.querySelectorAll<HTMLElement>('[role=radio]')[target - 1]?.focus())
}
</script>

<template>
  <div class="flex items-center gap-2">
    <div class="flex" role="radiogroup" :aria-label="t?.composer_rating_label" @mouseleave="hover = null">
      <button
        v-for="value in 5" :key="value" type="button" role="radio"
        :aria-checked="modelValue === value" :aria-label="label(value)"
        :tabindex="modelValue === value || (!modelValue && value === 1) ? 0 : -1" :disabled="disabled"
        class="grid size-8 place-items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan disabled:opacity-50"
        @mouseenter="hover = value" @focus="hover = null" @keydown="onKeydown($event, value)" @click="select(value)"
      >
        <Star :size="18" :class="value <= shown ? 'fill-amber-300 text-amber-300' : 'text-neutral-600'" aria-hidden="true" />
      </button>
    </div>
    <button v-if="modelValue" type="button" class="text-[11px] text-neutral-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan" @click="emit('update:modelValue', null)">{{ t?.composer_clear_rating }}</button>
  </div>
</template>
