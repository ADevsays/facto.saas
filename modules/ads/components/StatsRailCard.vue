<script setup lang="ts">
import { computed } from 'vue'
import { useRailOverview } from '../composables/useRailOverview'
import { formatCompactUsd } from '~/modules/ranking/utils/rail-overview'

// Tarjeta "Estadísticas" del riel derecho: métricas globales reales (mismas reglas que /stats).
// Skill facto-design: cifra protagonista en serif (como las KPI de /stats) con prefijo pequeño atenuado;
// el resto, filas secundarias con etiqueta sans neutral y valor serif blanco tabular. Sin iconos ni pastillas:
// el único acento de color es el verde de la facturación verificada (el mismo que el MRR de /stats y Mundial).
const props = defineProps<{
  title: string
  viewAllLabel: string
  labels: { revenue: string, revenueHint?: string, startups: string, viewsWeek: string, huntWeek: string }
}>()

const { locale } = useI18n()
const localePath = useLocalePath()
const { data, pending } = useRailOverview()

interface RailRow { key: string, label: string, value: string, zero: boolean }

const stats = computed(() => data.value?.stats ?? null)
const revenue = computed(() => formatCompactUsd(stats.value?.totalRevenue ?? 0).replace(/^\$/, ''))
const rows = computed<RailRow[]>(() => {
  const s = stats.value
  if (!s) return []
  const n = new Intl.NumberFormat(locale.value === 'en' ? 'en-US' : 'es-ES')
  const list: RailRow[] = [
    { key: 'startups', label: props.labels.startups, value: n.format(s.startups), zero: s.startups === 0 },
    { key: 'views', label: props.labels.viewsWeek, value: n.format(s.viewsWeek), zero: s.viewsWeek === 0 }
  ]
  // Lanzamientos: solo si Hunt está activo (no null). Un 0 se muestra atenuado, como los ceros de /stats.
  if (typeof s.huntLaunchesWeek === 'number') {
    list.push({ key: 'hunt', label: props.labels.huntWeek, value: n.format(s.huntLaunchesWeek), zero: s.huntLaunchesWeek === 0 })
  }
  return list
})
</script>

<template>
  <section v-if="pending || stats" class="hunt-rail-card rounded-2xl border border-white/10 bg-surface-elevated p-4 flex flex-col" aria-labelledby="stats-rail-title">
    <div class="flex items-baseline justify-between gap-2 pb-3 border-b border-white/10">
      <h2 id="stats-rail-title" class="min-w-0 truncate whitespace-nowrap text-[11px] font-medium text-white tracking-tight leading-snug">{{ title }}</h2>
      <NuxtLink :to="localePath('/stats')" class="text-[9px] whitespace-nowrap font-sans font-bold tracking-[0.14em] uppercase text-[#00D4FF] hover:text-white transition-colors shrink-0">{{ viewAllLabel }}</NuxtLink>
    </div>

    <template v-if="stats">
      <!-- Métrica protagonista: facturación verificada -->
      <div class="mt-3.5" :title="labels.revenueHint || undefined">
        <p class="flex items-center gap-1.5 text-[10px] leading-[14px] font-sans font-extralight tracking-widest uppercase text-neutral-400">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true"></span>
          <span>{{ labels.revenue }}</span>
          <span v-if="labels.revenueHint" class="sr-only">({{ labels.revenueHint }})</span>
        </p>
        <p class="stats-rail-num mt-2 h-8 font-serif font-bold text-[2rem] leading-none text-emerald-400 tracking-tight" :class="stats.totalRevenue === 0 ? 'opacity-40' : ''">
          <span class="text-[0.6em] opacity-70 font-normal mr-0.5 inline-block align-top">$</span>{{ revenue }}
        </p>
      </div>

      <!-- Métricas secundarias -->
      <dl class="mt-3.5 pt-3 border-t border-white/[0.06] space-y-[9px]">
        <div v-for="row in rows" :key="row.key" class="flex items-baseline justify-between gap-3 min-h-[20px]">
          <dt class="min-w-0 text-[11px] leading-[14px] font-sans font-extralight tracking-[0.08em] text-neutral-400">{{ row.label }}</dt>
          <dd class="stats-rail-num shrink-0 font-serif font-bold text-[15px] leading-5 transition-opacity" :class="row.zero ? 'text-neutral-400 opacity-40' : 'text-white'">{{ row.value }}</dd>
        </div>
      </dl>
    </template>

    <!-- Esqueleto: misma forma y alturas que la tarjeta final (cabecera, cifra 32 px, 3 filas de 20 px) -->
    <div v-else aria-hidden="true">
      <div class="mt-3.5">
        <span class="block h-[14px] w-28 rounded bg-white/[0.06] animate-pulse"></span>
        <span class="mt-2 block h-8 w-24 rounded-md bg-white/[0.06] animate-pulse"></span>
      </div>
      <div class="mt-3.5 pt-3 border-t border-white/[0.06] space-y-[9px]">
        <div v-for="n in 3" :key="n" class="h-5 flex items-center justify-between gap-3">
          <span class="h-3 w-24 rounded bg-white/[0.06] animate-pulse"></span>
          <span class="h-3.5 w-10 rounded bg-white/[0.06] animate-pulse"></span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.stats-rail-num { font-variant-numeric: lining-nums tabular-nums; font-feature-settings: 'lnum' 1, 'tnum' 1; }
</style>
