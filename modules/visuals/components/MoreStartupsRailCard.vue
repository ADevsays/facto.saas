<script setup lang="ts">
import SaasLogo from '~/ui/components/SaasLogo.vue'
import { useMoreStartups } from '../composables/useMoreStartups'
import es from '../locales/es.json'
import en from '../locales/en.json'

// Tarjeta de la columna derecha de la ficha, bajo el último anuncio. Mismo lenguaje visual que "Ganadores anteriores".
// Si no hay datos no se renderiza.
const route = useRoute()
const localePath = useLocalePath()
const { t } = useLanguage({ es, en })
const slug = computed(() => (/^saas-slug/.test(String(route.name)) ? String(route.params.slug || '') : ''))
// Solo con contenido propio en la ficha (la vista lo marca); sin él no se renderiza ni se carga la reserva desde aquí.
const richSlug = useState<string>('facto_profile_rich_slug', () => '')
const hasRichContent = computed(() => !!slug.value && richSlug.value === slug.value)
const { rail: items } = useMoreStartups(slug, hasRichContent)
</script>

<template>
  <section v-if="slug && hasRichContent && items.length" class="hunt-rail-card flex flex-col rounded-2xl border border-white/10 bg-surface-elevated p-4" :aria-label="`${t.profile.more.title_start} ${t.profile.more.title_highlight}`">
    <div class="flex items-baseline justify-between gap-2 border-b border-white/10 pb-3">
      <h2 class="min-w-0 truncate whitespace-nowrap text-[11px] font-medium leading-snug tracking-tight text-white">{{ t.profile.more.title_start }} {{ t.profile.more.title_highlight }}</h2>
      <NuxtLink :to="localePath('/saas')" class="shrink-0 whitespace-nowrap font-sans text-[9px] font-bold uppercase tracking-[0.14em] text-[#00D4FF] transition-colors hover:text-white">{{ t.profile.more.view_all }}</NuxtLink>
    </div>
    <ul class="mt-3.5 space-y-[13px]">
      <li v-for="item in items" :key="item.id">
        <NuxtLink :to="localePath(`/saas/${item.slug}`)" class="group flex items-center gap-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan">
          <div class="flex h-[29.5px] w-[29.5px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-surface-dark">
            <SaasLogo :src="item.logoUrl" :alt="item.name" :initial="item.name?.[0] || 'S'" size="sm" :website-url="item.websiteUrl" />
          </div>
          <div class="min-w-0">
            <p class="truncate text-[12.5px] font-normal text-neutral-200 transition-colors group-hover:text-[#00D4FF]">{{ item.name }}</p>
            <p v-if="item.category" class="truncate text-[10px] font-extralight tracking-[0.08em] text-neutral-400">{{ item.category }}</p>
          </div>
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>
