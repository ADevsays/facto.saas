<script setup lang="ts">
import { computed } from 'vue'
import { useRailOverview } from '../composables/useRailOverview'
import { formatCompactUsd, localizeCountryName } from '~/modules/ranking/utils/rail-overview'

// Tarjeta "Mundial" del riel derecho: top 5 países por facturación (sin incógnito), enlace al ranking mundialista.
defineProps<{ title: string, viewAllLabel: string }>()

const { locale } = useI18n()
const localePath = useLocalePath()
const { data, pending } = useRailOverview()

const countries = computed(() => (data.value?.countries ?? []).map(country => ({
  ...country,
  label: localizeCountryName(country.isoCode, country.name, locale.value),
  flagSrc: country.isoCode ? `https://flagcdn.com/w40/${country.isoCode}.png` : null,
  total: formatCompactUsd(country.totalRevenue)
})))
</script>

<template>
  <section v-if="pending || countries.length" class="hunt-rail-card rounded-2xl border border-white/10 bg-surface-elevated p-4 flex flex-col" aria-labelledby="world-rail-title">
    <div class="flex items-baseline justify-between gap-2 pb-3 border-b border-white/10">
      <h2 id="world-rail-title" class="min-w-0 truncate whitespace-nowrap text-[11px] font-medium text-white tracking-tight leading-snug">{{ title }}</h2>
      <NuxtLink :to="localePath('/saas/pais')" class="text-[9px] whitespace-nowrap font-sans font-bold tracking-[0.14em] uppercase text-[#00D4FF] hover:text-white transition-colors shrink-0">{{ viewAllLabel }}</NuxtLink>
    </div>

    <ol v-if="countries.length" class="mt-3.5 space-y-[11px]">
      <li v-for="(country, index) in countries" :key="country.slug">
        <NuxtLink :to="localePath(`/saas/pais/${country.slug}`)" class="group flex items-center justify-between gap-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan">
          <span class="flex items-center gap-2 min-w-0">
            <span class="text-[11.5px] font-mono tabular-nums text-neutral-400 w-4 text-center shrink-0">#{{ index + 1 }}</span>
            <span class="w-[26px] h-[18px] my-[2px] rounded-[4px] border border-white/10 bg-surface-dark overflow-hidden shrink-0 flex items-center justify-center">
              <img v-if="country.flagSrc" :src="country.flagSrc" alt="" width="26" height="18" class="w-full h-full object-cover" loading="lazy" decoding="async">
              <span v-else class="text-[10px]" aria-hidden="true">{{ country.flag }}</span>
            </span>
            <span class="text-[12.5px] font-normal text-neutral-200 group-hover:text-[#00D4FF] transition-colors truncate">{{ country.label }}</span>
          </span>
          <span class="text-[11.5px] font-mono tabular-nums text-emerald-400 shrink-0">{{ country.total }}</span>
        </NuxtLink>
      </li>
    </ol>

    <div v-else class="mt-3.5 space-y-[11px]" aria-hidden="true">
      <div v-for="n in 5" :key="n" class="h-[22px] flex items-center gap-2">
        <span class="w-4 h-3 rounded bg-white/[0.06] animate-pulse"></span>
        <span class="w-[26px] h-[18px] rounded-[4px] bg-white/[0.06] animate-pulse"></span>
        <span class="flex-1 h-3 rounded bg-white/[0.06] animate-pulse"></span>
        <span class="w-10 h-3 rounded bg-white/[0.06] animate-pulse"></span>
      </div>
    </div>
  </section>
</template>
