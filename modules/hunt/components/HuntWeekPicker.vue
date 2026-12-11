<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ChevronDown } from 'lucide-vue-next'
import es from '../locales/es.json'
import en from '../locales/en.json'
import { addDays, lastWeekStarts, launchWeekNumber } from '../utils/week'

// Selector de semana. La semana del primer lanzamiento es la "Semana 1" (no el número ISO del año).
const props = defineProps<{ currentWeekStart: string; firstWeekStart?: string | null; activeWeekStart?: string }>()

const { t, locale } = useLanguage({ es, en })
const localePath = useLocalePath()
const open = ref(false)
const root = ref<HTMLElement | null>(null)

const firstMonday = computed(() => props.firstWeekStart || props.currentWeekStart)
const activeStart = computed(() => props.activeWeekStart || props.currentWeekStart)
const fmt = computed(() => new Intl.DateTimeFormat(locale.value === 'en' ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }))
const label = (number: number) => (t.value?.week_pill ?? '').replace('{week}', String(number))
const weeks = computed(() => lastWeekStarts(props.currentWeekStart, 8)
  .filter(start => start >= firstMonday.value)
  .reverse()
  .map(start => ({
    start,
    number: launchWeekNumber(start, firstMonday.value),
    range: `${fmt.value.format(new Date(`${start}T12:00:00Z`))} – ${fmt.value.format(new Date(`${addDays(start, 6)}T12:00:00Z`))}`
  })))
const activeLabel = computed(() => label(launchWeekNumber(activeStart.value, firstMonday.value)))

function onDocClick(event: MouseEvent) {
  if (open.value && root.value && !root.value.contains(event.target as Node)) open.value = false
}
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}
onMounted(() => {
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div ref="root" class="relative">
    <button
      type="button"
      class="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#131316] px-3.5 py-2 text-xs font-sans text-neutral-300 shadow-[0_4px_12px_rgba(0,0,0,0.45)] transition-colors duration-500 hover:border-white/25 hover:text-white"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-label="t?.week_nav"
      @click="open = !open"
    >
      <span>{{ activeLabel }}</span>
      <ChevronDown :size="12" class="text-neutral-500 transition-transform duration-300" :class="{ 'rotate-180': open }" />
    </button>

    <Transition name="picker">
      <ul
        v-if="open"
        role="menu"
        class="absolute right-0 z-30 mt-2 w-[min(15rem,calc(100vw-2rem))] max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-[#131316] p-1.5 shadow-[0_20px_60px_rgba(0,0,0,0.7)]"
      >
        <li v-for="week in weeks" :key="week.start" role="none">
          <NuxtLink
            role="menuitem"
            :to="localePath({ path: '/hunt/week', query: { start: week.start } })"
            class="flex items-center justify-between gap-3 rounded-lg px-3 py-3 sm:py-2.5 text-xs font-sans transition-colors"
            :class="week.start === activeStart ? 'bg-white text-black font-semibold' : 'text-neutral-300 hover:bg-white/5 hover:text-white'"
            @click="open = false"
          >
            <span>{{ label(week.number) }}</span>
            <span class="tabular-nums" :class="week.start === activeStart ? 'text-black/60' : 'text-neutral-500'">{{ week.range }}</span>
          </NuxtLink>
        </li>
      </ul>
    </Transition>
  </div>
</template>

<style scoped>
.picker-enter-active, .picker-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.picker-enter-from, .picker-leave-to { opacity: 0; transform: translateY(-4px); }
</style>
