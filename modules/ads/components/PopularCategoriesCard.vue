<script setup lang="ts">
import { computed } from 'vue'
import { getCategoryDisplayName } from '~/utils/categories'
import type { PopularCategory } from '~/modules/ranking/utils/popular-categories'

defineProps<{ title: string, viewAllLabel: string }>()

const { locale } = useI18n()
const route = useRoute()
const localePath = useLocalePath()

const { data, pending } = useLazyFetch<PopularCategory[]>('/api/categories/popular', {
  key: 'facto-popular-categories',
  default: () => []
})

const activeSlug = computed(() => (route.path.includes('/saas/categoria/') ? String(route.params.slug ?? '') : ''))
const pills = computed(() => (data.value ?? []).map(category => ({
  slug: category.slug,
  label: getCategoryDisplayName(category.slug, category.name, locale.value),
  to: localePath(`/saas/categoria/${category.slug}`)
})))
const skeletonWidths = ['w-16', 'w-20', 'w-14', 'w-24', 'w-[70px]', 'w-[88px]']
</script>

<template>
  <section v-if="pending || pills.length" class="hunt-rail-card rounded-2xl border border-white/10 bg-[#131316] p-4 flex flex-col" aria-labelledby="popular-categories-title">
    <div class="flex items-baseline justify-between gap-2 pb-3 border-b border-white/10">
      <h2 id="popular-categories-title" class="min-w-0 truncate whitespace-nowrap text-[11px] font-medium text-white tracking-tight leading-snug">
        {{ title }}
      </h2>
      <NuxtLink :to="localePath('/saas')" class="text-[9px] whitespace-nowrap font-sans font-bold tracking-[0.14em] uppercase text-[#00D4FF] hover:text-white transition-colors shrink-0">
        {{ viewAllLabel }}
      </NuxtLink>
    </div>

    <ul v-if="pills.length" class="mt-3.5 flex flex-wrap gap-x-1.5 gap-y-2">
      <li v-for="pill in pills" :key="pill.slug" class="flex">
        <NuxtLink
          :to="pill.to"
          :aria-current="activeSlug === pill.slug ? 'page' : undefined"
          class="inline-flex items-center rounded-full border bg-surface-dark px-3 py-1 text-[11px] font-extralight tracking-[0.08em] leading-none transition-colors duration-500 hover:border-[#00D4FF]/40 hover:text-white"
          :class="activeSlug === pill.slug ? 'border-[#00D4FF]/50 text-white' : 'border-white/10 text-neutral-300'"
        >
          {{ pill.label }}
        </NuxtLink>
      </li>
    </ul>

    <div v-else class="mt-3.5 flex flex-wrap gap-x-1.5 gap-y-2" aria-hidden="true">
      <span v-for="width in skeletonWidths" :key="width" class="h-[26px] rounded-full border border-white/10 bg-white/[0.04] animate-pulse" :class="width"></span>
    </div>
  </section>
</template>
