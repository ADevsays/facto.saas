<script setup lang="ts">
import { useRuntimeConfig } from '#app'
import SaasLogo from '~/ui/components/SaasLogo.vue'
import type { HuntListItem } from '../types'
import es from '../locales/es.json'
import en from '../locales/en.json'

const config = useRuntimeConfig()
const { t } = useLanguage({ es, en })
const localePath = useLocalePath()
const { data } = config.public.huntEnabled
  ? await useFetch<{ items: HuntListItem[]; rankingDate: string | null; isFallbackDate: boolean }>('/api/hunt/home', { key: 'hunt-home-rail' })
  : { data: ref(null) }
</script>

<template>
  <aside v-if="data?.items?.length" class="hunt-rail mx-auto mt-8 w-full max-w-5xl overflow-hidden rounded-3xl border border-white/10 bg-surface-elevated p-4 sm:p-5">
    <div class="mb-4 flex items-center justify-between">
      <h2 class="font-serif text-lg text-white">Hunt</h2>
      <NuxtLink :to="localePath('/hunt/all')" class="text-[10px] uppercase tracking-wider text-cyan-200 hover:text-white">{{ t?.title }}</NuxtLink>
    </div>
    <div class="flex gap-3 overflow-x-auto pb-1 xl:flex-col xl:overflow-visible xl:pb-0">
      <NuxtLink v-for="item in data.items" :key="item.entryId" :to="localePath(`/saas/${item.slug}`)" class="flex min-w-[210px] items-center gap-3 rounded-2xl px-2 py-2 transition hover:bg-white/5 xl:min-w-0">
        <span class="w-5 shrink-0 text-center font-mono text-xs text-neutral-500">{{ item.position }}</span>
        <SaasLogo :src="item.logoUrl" :alt="item.name" :initial="item.name?.[0] || 'S'" size="sm" :website-url="item.websiteUrl" />
        <span class="min-w-0 flex-1 truncate text-xs text-neutral-200">{{ item.name }}</span>
        <span class="font-mono text-xs text-cyan-100">{{ item.score }}</span>
      </NuxtLink>
    </div>
  </aside>
</template>

<style scoped>
.hunt-rail { animation: rail-in 360ms ease-out both; }
@media (min-width: 1600px) { .hunt-rail { position: absolute; left: calc(100% + 24px); top: 16rem; width: 14rem; max-width: 14rem; margin: 0; padding: 1rem; } }
@media (prefers-reduced-motion: reduce) { .hunt-rail { animation: none; } }
@keyframes rail-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
</style>
