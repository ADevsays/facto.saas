<script setup lang="ts">
import type { HuntMediaItem } from '../types'
import HuntScreenshotCarousel from '../components/HuntScreenshotCarousel.vue'
import SaasLogo from '~/ui/components/SaasLogo.vue'
import { descriptionBlockState } from '../utils/description-block'
import { bogotaDate } from '../utils/week'
import es from '../locales/es.json'
import en from '../locales/en.json'

// Recuadro de ancho completo bajo la trayectoria: cabecera (logo, nombre, lanzamiento, frase),
// descripción larga y capturas. `expected` reserva la altura del cuerpo mientras carga.
const props = defineProps<{
  name: string
  logoUrl: string | null
  websiteUrl?: string | null
  tagline: string
  launchDate: string | null | undefined
  longDescription: string | null | undefined
  media: HuntMediaItem[] | undefined
  pending: boolean
  expected: boolean
}>()
const { t, language } = useLanguage({ es, en })
const state = computed(() => descriptionBlockState({ longDescription: props.longDescription, mediaCount: props.media?.length, pending: props.pending, expected: props.expected }))
const launchLabel = computed(() => {
  if (!props.launchDate) return ''
  if (props.launchDate === bogotaDate()) return t.value?.launched_today || ''
  const date = new Intl.DateTimeFormat(language.value === 'en' ? 'en-US' : 'es-CO', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${props.launchDate}T12:00:00Z`))
  return (t.value?.launched_on || '').replace('{date}', date)
})
</script>

<template>
  <section class="mx-auto mt-6 w-full max-w-5xl rounded-3xl border border-white/10 bg-surface-elevated p-6 md:p-8" :aria-label="t?.description_section_label">
    <header class="flex items-center gap-4">
      <SaasLogo :src="logoUrl" :alt="name" :initial="name?.charAt(0)?.toUpperCase() || '?'" size="xl" rounded="xl" :website-url="websiteUrl" class="shrink-0" />
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 class="truncate font-serif text-xl tracking-tight text-white md:text-2xl">{{ name }}</h2>
          <span v-if="launchLabel" class="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-neutral-300"><span class="h-1.5 w-1.5 rounded-full bg-[#00D4FF] shadow-[0_0_8px_rgba(0,212,255,0.7)]" aria-hidden="true" />{{ launchLabel }}</span>
        </div>
        <p class="mt-1 text-xs text-neutral-400 md:text-sm">{{ tagline }}</p>
      </div>
    </header>

    <div v-if="state === 'skeleton'" class="mt-6" aria-hidden="true">
      <div class="space-y-2.5"><div class="h-3.5 w-full animate-pulse rounded bg-neutral-800" /><div class="h-3.5 w-5/6 animate-pulse rounded bg-neutral-800" /><div class="h-3.5 w-2/3 animate-pulse rounded bg-neutral-800" /></div>
      <div class="mt-6 aspect-video w-full animate-pulse rounded-2xl bg-neutral-800" />
    </div>
    <template v-else>
      <p v-if="longDescription?.trim()" class="mt-6 max-w-none whitespace-pre-line break-words font-sans text-sm font-extralight leading-relaxed tracking-[0.04em] text-neutral-300 md:text-base">{{ longDescription }}</p>
      <HuntScreenshotCarousel v-if="media?.length" :media="media" class="mt-6" />
    </template>
    <slot />
  </section>
</template>
