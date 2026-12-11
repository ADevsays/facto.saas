<script setup lang="ts">
import { ref, watch } from 'vue'
import { Minus, Plus } from 'lucide-vue-next'
import { useLanguage } from '~/composables/useLanguage'
import { useAdAnalytics } from '../composables/useAdAnalytics'
import es from '../locales/es.json'
import en from '../locales/en.json'

const { t } = useLanguage({ es, en })
const analytics = useAdAnalytics()

const props = defineProps<{
  customBid: number
  minPrice: number
}>()

const emit = defineEmits<{
  (e: 'update:customBid', val: number): void
  (e: 'decrement'): void
  (e: 'increment', amount?: number): void
}>()

const inputRef = ref<HTMLInputElement | null>(null)
const inputVal = ref(String(props.customBid))

watch(() => props.customBid, (newVal) => {
  inputVal.value = String(newVal)
})

function onIncrement() {
  analytics.recordModalInteraction('bid_increment', { bidValue: props.customBid + 1 })
  emit('increment', 1)
}

function onDecrement() {
  analytics.recordModalInteraction('bid_decrement', { bidValue: Math.max(props.minPrice, props.customBid - 1) })
  emit('decrement')
}

function handleFocus(e: Event) {
  const target = e.target as HTMLInputElement
  analytics.recordModalInteraction('bid_input_focus', { bidValue: props.customBid })
  target.select()
}

function handleInput(e: Event) {
  const target = e.target as HTMLInputElement
  const raw = target.value.replace(/[^0-9]/g, '')
  inputVal.value = raw
  const parsed = parseInt(raw, 10)
  if (!isNaN(parsed) && parsed >= props.minPrice) {
    emit('update:customBid', parsed)
  }
}

function handleKeyDown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    ;(e.target as HTMLInputElement).blur()
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    onIncrement()
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    onDecrement()
  }
}

function handleBlur() {
  const parsed = parseInt(inputVal.value, 10)
  if (isNaN(parsed) || parsed < props.minPrice) {
    inputVal.value = String(props.minPrice)
    emit('update:customBid', props.minPrice)
  } else {
    inputVal.value = String(parsed)
    emit('update:customBid', parsed)
  }
}
</script>

<template>
  <div class="flex flex-col items-center gap-1.5">
    <div class="flex items-center justify-center gap-3 sm:gap-5">
      <button
        type="button"
        @click="onDecrement"
        :disabled="customBid <= minPrice"
        class="w-11 h-11 rounded-full border border-white/10 hover:bg-white/10 active:scale-95 disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-white transition-all cursor-pointer shrink-0"
        :aria-label="t.modal.sale.decrease_bid"
      >
        <Minus class="w-4 h-4" />
      </button>

      <div
        class="flex items-baseline justify-center gap-1.5 min-w-0 cursor-text"
        @click="inputRef?.focus()"
      >
        <span class="text-3xl font-mono font-bold text-[#00D4FF] select-none">$</span>
        <input
          ref="inputRef"
          type="text"
          inputmode="numeric"
          pattern="[0-9]*"
          :value="inputVal"
          @focus="handleFocus"
          @click="handleFocus"
          @input="handleInput"
          @keydown="handleKeyDown"
          @blur="handleBlur"
          class="w-20 sm:w-24 bg-transparent text-center text-[42px] sm:text-5xl leading-none font-mono font-bold text-[#00D4FF] tracking-tight focus-visible:outline-none focus:bg-white/[0.04] rounded-lg transition-colors selection:bg-[#00D4FF]/40 selection:text-white"
          :aria-label="t.modal.sale.your_bid_aria"
        />
        <span class="text-xs font-mono font-bold text-neutral-500 uppercase shrink-0 select-none">USD</span>
      </div>

      <button
        type="button"
        @click="onIncrement"
        class="w-11 h-11 rounded-full border border-white/10 hover:bg-white/10 active:scale-95 flex items-center justify-center text-white transition-all cursor-pointer shrink-0"
        :aria-label="t.modal.sale.increase_bid"
      >
        <Plus class="w-4 h-4" />
      </button>
    </div>

    <span
      class="text-[11px] font-mono text-center"
      :class="customBid < minPrice ? 'text-amber-300' : 'text-neutral-400'"
    >
      {{ (customBid < minPrice ? t.modal.sale.guard_min : t.modal.sale.guard_ok).replace('{price}', String(customBid < minPrice ? minPrice : customBid + 1)) }}
    </span>
  </div>
</template>
