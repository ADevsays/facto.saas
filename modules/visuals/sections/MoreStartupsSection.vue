<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useSaasList } from '~/composables/useSaasList'
import type { SaasListItem } from '~/modules/ranking/types'
import { useMoreStartups } from '../composables/useMoreStartups'
import SaasGemCard from '../components/SaasGemCard.vue'
import { ArrowRight } from 'lucide-vue-next'

import es from '../locales/es.json'
import en from '../locales/en.json'
const { t } = useLanguage({ es, en })
const localePath = useLocalePath()

// Pie de la ficha: 3 startups DISTINTAS de las 10 de la tarjeta lateral (MoreStartupsRailCard). La elección sale de
// useMoreStartups (misma reserva cacheada, sin peticiones extra); el diseño es el original (SaasGemCard).
const props = defineProps<{ currentSlug: string }>()
const { footer } = useMoreStartups(() => props.currentSlug)
const { items: catalog, fetchAll } = useSaasList({ server: false, scope: 'recommendations' })

// SaasGemCard necesita el elemento completo del catálogo; si alguna elegida no está en él, se usa una versión mínima.
const moreStartups = computed<SaasListItem[]>(() => footer.value.map(item => catalog.value.find(c => c.id === item.id) ?? ({
  id: item.id, name: item.name, slug: item.slug, logoUrl: item.logoUrl, websiteUrl: item.websiteUrl, founderName: null,
  description: null, isIncognito: false, mrr: null, currency: 'USD', category: item.category, categorySlug: '',
  categories: [], country: null, provider: null, views: item.views ?? undefined, publishedAt: ''
} as SaasListItem)))

onMounted(() => { fetchAll() })
</script>

<template>
  <div v-if="moreStartups.length" class="w-full max-w-5xl mt-12 md:mt-14 pt-10 md:pt-12 border-t border-white/5 flex flex-col items-center">

    <!-- Header with Title and Button -->
    <div class="w-full flex items-end justify-between mb-10 border-b border-white/5 pb-4">
      <h2 class="font-serif text-3xl text-white tracking-tight">
        {{ t.profile.more.title_start }} <span class="text-transparent bg-clip-text bg-gradient-to-r from-white to-[#00D4FF]/70 drop-shadow-[0_0_15px_rgba(0,212,255,0.4)]">{{ t.profile.more.title_highlight }}</span>
      </h2>

      <NuxtLink :to="localePath('/saas')" class="group flex items-center gap-2 text-xs font-sans tracking-widest uppercase text-neutral-400 hover:text-white transition-colors mb-1">
        {{ t.profile.more.view_all }}
        <ArrowRight class="w-4 h-4 text-neutral-500 group-hover:text-[#00D4FF] transition-all duration-300 group-hover:translate-x-1" />
      </NuxtLink>
    </div>

    <!-- Cards Grid -->
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10 w-full relative z-10">
      <SaasGemCard
        v-for="(s, index) in moreStartups"
        :key="s.id"
        :saas="s"
        :index="index"
      />
    </div>
  </div>
</template>
