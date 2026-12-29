<script setup lang="ts">
import { BadgeCheck, MessageSquare } from 'lucide-vue-next'
import SaasLogo from '~/ui/components/SaasLogo.vue'
import { slugify } from '~/utils/slugify'
import type { HuntListItem, HuntVoteValue } from '../types'
import HuntVoteControl from './HuntVoteControl.vue'
import es from '../locales/es.json'
import en from '../locales/en.json'

const props = defineProps<{ item: HuntListItem; pending?: boolean; own?: boolean; accent: string }>()
const emit = defineEmits<{ vote: [value: HuntVoteValue] }>()
const { t } = useLanguage({ es, en })
const localePath = useLocalePath()
</script>

<template>
  <article class="hunt-card group relative isolate cursor-pointer flex items-center gap-3 sm:gap-5 rounded-2xl border border-white/10 bg-surface-home-card backdrop-blur-sm px-3.5 sm:px-5 py-4 sm:py-[22.5px] transition-all duration-500" :style="{ '--card-accent': accent }">
    <NuxtLink :to="localePath(`/saas/${item.slug}`)" class="relative z-10 shrink-0 block" :aria-label="item.name" tabindex="-1">
      <!-- El logo llena el marco: mismo radio y sin el borde interno de SaasLogo (dejaba una franja negra con esquinas desiguales). -->
      <div class="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden">
        <SaasLogo :src="item.logoUrl" :alt="item.name" :initial="item.name?.[0] || 'S'" size="custom" rounded="xl" class="w-full h-full text-lg !border-0 !rounded-xl" :website-url="item.websiteUrl" />
      </div>
    </NuxtLink>

    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-2 min-w-0">
        <!-- Enlace "estirado": su ::after cubre toda la card, así que cualquier clic en ella abre la startup. -->
        <NuxtLink :to="localePath(`/saas/${item.slug}`)" class="card-link min-w-0 after:absolute after:inset-0 after:z-0 after:content-['']">
          <h2 class="card-name truncate text-[15px] sm:text-base font-semibold text-white tracking-tight transition-colors duration-300">
            {{ item.name }}
          </h2>
        </NuxtLink>
        <span class="card-rank shrink-0 rounded-md border px-1.5 py-px font-mono text-[10px] leading-4 tabular-nums">
          #{{ item.position }}
        </span>
        <BadgeCheck v-if="item.verified" :size="15" class="card-check shrink-0" aria-hidden="true" />
      </div>

      <p class="mt-1 line-clamp-2 sm:truncate text-[13px] sm:text-sm leading-snug font-extralight tracking-[0.02em] text-neutral-300">
        {{ item.tagline }}
      </p>

      <div class="mt-2 sm:mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span v-if="item.category" class="rounded-md border border-white/10 bg-[#030305] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-400">
          {{ item.category }}
        </span>

        <NuxtLink
          v-if="item.founderName"
          :to="localePath(`/founder/${slugify(item.founderName)}?from=${item.slug}`)"
          class="relative z-10 inline-flex items-center gap-2 transition-colors hover:text-white"
        >
          <img
            v-if="item.founderAvatarUrl"
            :src="item.founderAvatarUrl"
            :alt="item.founderName"
            class="w-5 h-5 rounded-md object-cover border border-white/10 shrink-0"
            loading="lazy"
          />
          <span
            v-else
            class="card-avatar w-5 h-5 rounded-md border text-[10px] font-semibold flex items-center justify-center shrink-0 uppercase"
          >
            {{ item.founderName[0] }}
          </span>
          <span class="text-xs font-sans text-neutral-300 truncate max-w-[120px] sm:max-w-[160px]">
            {{ item.founderName }}
          </span>
        </NuxtLink>

        <!-- Móvil: los comentarios pasan a la fila de metadatos para dejar espacio al nombre y al voto -->
        <NuxtLink
          :to="localePath(`/saas/${item.slug}`)"
          class="relative z-10 sm:hidden inline-flex items-center gap-1 text-xs text-neutral-400 tabular-nums"
          :aria-label="t?.comments?.replace('{count}', String(item.commentsCount))"
        >
          <MessageSquare :size="13" class="stroke-[1.8]" />
          {{ item.commentsCount }}
        </NuxtLink>
      </div>
    </div>

    <div class="flex items-center gap-2.5 sm:gap-3 shrink-0">
      <NuxtLink
        :to="localePath(`/saas/${item.slug}`)"
        class="relative z-10 hidden sm:flex flex-col items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-white/10 bg-[#030305] shadow-[0_4px_12px_rgba(0,0,0,0.45)] text-neutral-400 transition-all duration-500 hover:border-white/25 hover:text-white"
        :aria-label="t?.comments?.replace('{count}', String(item.commentsCount))"
      >
        <MessageSquare :size="14" class="stroke-[1.8]" />
        <span class="text-xs font-medium mt-1 tabular-nums leading-none">
          {{ item.commentsCount }}
        </span>
      </NuxtLink>

      <!-- @click.stop: el botón de voto (también desactivado para el dueño) no debe llegar a la card ni abrir la startup. -->
      <div class="relative z-10" @click.stop>
        <HuntVoteControl :item="item" :pending="pending" :own="own" @vote="emit('vote', $event)" />
      </div>
    </div>
  </article>
</template>

<style scoped>
.hunt-card {
  --card-accent: #fbbf24;
  position: relative;
  isolation: isolate;
  border-color: color-mix(in srgb, var(--card-accent) 14%, #1e1e23);
  box-shadow: 6px 6px 14px -8px color-mix(in srgb, var(--card-accent) 14%, transparent);
  overflow: hidden;
}
.hunt-card::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background: radial-gradient(circle at 100% 100%, color-mix(in srgb, var(--card-accent) 8%, transparent) 0%, transparent 40%);
  transition: opacity 500ms;
}
.hunt-card:hover {
  border-color: color-mix(in srgb, var(--card-accent) 24%, #1e1e23);
  box-shadow: 6px 6px 16px -8px color-mix(in srgb, var(--card-accent) 22%, transparent);
}
.card-link:hover .card-name,
.hunt-card:hover .card-name { color: var(--card-accent); }
.card-rank {
  color: var(--card-accent);
  border-color: color-mix(in srgb, var(--card-accent) 40%, transparent);
  background: color-mix(in srgb, var(--card-accent) 10%, transparent);
}
.card-check { color: var(--card-accent); }
.card-avatar {
  color: var(--card-accent);
  border-color: color-mix(in srgb, var(--card-accent) 35%, transparent);
  background: color-mix(in srgb, var(--card-accent) 15%, transparent);
}
</style>
