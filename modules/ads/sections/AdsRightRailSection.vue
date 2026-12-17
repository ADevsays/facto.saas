<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ArrowRight, Rocket } from 'lucide-vue-next'
import type { AdSlot } from '../types'
import AdCard from '../components/AdCard.vue'
import AdEmptyCard from '../components/AdEmptyCard.vue'
import AdCtaCard from '../components/AdCtaCard.vue'
import PopularCategoriesCard from '../components/PopularCategoriesCard.vue'
import WorldRankingRailCard from '../components/WorldRankingRailCard.vue'
import StatsRailCard from '../components/StatsRailCard.vue'
import MoreStartupsRailCard from '~/modules/visuals/components/MoreStartupsRailCard.vue'
import SaasLogo from '~/ui/components/SaasLogo.vue'
import { useAdsSlots } from '../composables/useAdsSlots'
import { useRailOverview } from '../composables/useRailOverview'
import { getAdSlotBasePrice } from '../const/slots'
import { useAddAdModal } from '~/composables/useAddAdModal'
import type { HuntWinnerItem } from '~/modules/hunt/types'
import huntEs from '~/modules/hunt/locales/es.json'
import huntEn from '~/modules/hunt/locales/en.json'

// Columna derecha. Dos variantes:
// - 'rail': rail fijo a la derecha, solo en escritorio (xl). Contenido completo.
// - 'inline': bloque en el flujo de la página, solo en móvil/tablet (< xl). Sin anuncios ni Anúnciate:
//   cierre semanal → ganadores anteriores → Mundial → Categorías populares → Estadísticas →
//   acceso a Hunt → canal oficial → startups recomendadas. Mismos componentes y misma key de datos
//   que el riel, y nunca se pintan a la vez (rail: display none < xl; inline: display none ≥ xl).
const props = withDefaults(defineProps<{ variant?: 'rail' | 'inline' }>(), { variant: 'rail' })
const isRail = computed(() => props.variant === 'rail')
const { openBuy, openCta } = useAddAdModal()
const { safeSlots, freeSlotsCount } = useAdsSlots()
const { t: huntT } = useLanguage({ es: huntEs, en: huntEn })
const localePath = useLocalePath()
const route = useRoute()

const TELEGRAM_URL = 'https://t.me/factosaas'
const SHOW_WEEK_COUNTDOWN = false // Oculto por ahora: Hunt enlaza a /hunt/all

const winners = useState<HuntWinnerItem[]>('facto_hunt_rail_winners', () => [])
const winnersLoading = useState<boolean>('facto_hunt_rail_winners_loading', () => false)

const now = ref(Date.now())
let countdownTimer: ReturnType<typeof setInterval> | undefined
function nextWeekCloseMs(from: number) {
  const bogota = new Date(from - 5 * 3600_000)
  const day = bogota.getUTCDay() // 0 = domingo
  const daysToMonday = ((8 - day) % 7) || 7
  const closeBogota = Date.UTC(bogota.getUTCFullYear(), bogota.getUTCMonth(), bogota.getUTCDate() + daysToMonday)
  return closeBogota + 5 * 3600_000
}
const WEEK_MS = 7 * 86400_000
const weekProgress = computed(() => {
  const remaining = nextWeekCloseMs(now.value) - now.value
  return Math.min(100, Math.max(0, ((WEEK_MS - remaining) / WEEK_MS) * 100))
})
const countdownUnits = computed(() => {
  const total = Math.max(0, Math.floor((nextWeekCloseMs(now.value) - now.value) / 1000))
  const pad = (n: number) => String(n).padStart(2, '0')
  const days = Math.floor(total / 86400)
  const units = [
    { value: pad(Math.floor((total % 86400) / 3600)), label: 'h' },
    { value: pad(Math.floor((total % 3600) / 60)), label: 'm' },
    { value: pad(total % 60), label: 's' }
  ]
  return days > 0 ? [{ value: String(days), label: 'd' }, ...units] : units
})

// Semana sin lanzamientos: el contador invita a lanzar el primero en vez de llevar a una semana vacía.
const { data: railOverview } = useRailOverview()
const noLaunchesThisWeek = computed(() => railOverview.value?.stats?.huntLaunchesWeek === 0)
const onHuntRoute = computed(() => /^(\/en)?\/hunt(\/|$)/.test(route.path))
const sideSlots = computed<AdSlot[]>(() => safeSlots.value.slice(10, onHuntRoute.value ? 11 : 12))
// Para que el riel no crezca sin límite, las tarjetas informativas se ocultan donde son redundantes:
// - Mundial: en el propio ranking mundialista (/saas/pais, /en/saas/country y sus países).
// - Estadísticas: en /stats y en la ficha /saas/[slug] (allí va "startups recomendadas").
const onWorldRoute = computed(() => /^(\/en)?\/saas\/(pais|country)(\/|$)/.test(route.path))
const onStatsRoute = computed(() => /^(\/en)?\/stats(\/|$)/.test(route.path))
const onProfileRoute = computed(() => /^saas-slug/.test(String(route.name ?? '')))
const showWorldCard = computed(() => !onWorldRoute.value)
const showStatsCard = computed(() => !onStatsRoute.value && !onProfileRoute.value)

onMounted(async () => {
  now.value = Date.now()
  if (SHOW_WEEK_COUNTDOWN) {
    countdownTimer = setInterval(() => { now.value = Date.now() }, 1000)
  }

  if (!winners.value.length && !winnersLoading.value) {
    winnersLoading.value = true
    try {
      // Ganador de cada uno de los últimos días con lanzamientos cerrados (no una ventana móvil de 7 días,
      // que se vaciaba en cuanto pasaba una semana sin lanzamientos). Ver modules/hunt/utils/winners.ts.
      const res = await $fetch<HuntWinnerItem[]>('/api/hunt/winners', { query: { limit: 5 } })
      if (Array.isArray(res) && res.length) winners.value = res.slice(0, 5)
    } catch {} finally {
      winnersLoading.value = false
    }
  }
})
onUnmounted(() => clearInterval(countdownTimer))

function onEmptySlotClick(position: number) {
  const slot = safeSlots.value.find(item => item.position === position)
  openBuy(position, slot?.currentPrice ?? getAdSlotBasePrice(position), null, 'band_card')
}
</script>

<template>
  <aside :class="['ads-right-rail', isRail ? 'ads-right-rail--rail' : 'ads-right-rail--inline']" aria-label="Hunt y Anúnciate">
    <div class="ads-right-stack">
      <!-- 0. Anúnciate aquí: primero de la columna y fijo (sticky) para seguir al usuario al hacer scroll -->
      <div v-if="isRail" class="ad-cta-slot">
        <AdCtaCard :free-slots="freeSlotsCount" rail placement="right_rail" @click="openCta()" />
      </div>

      <!-- 1. Contador de cierre semanal -->
      <section v-if="SHOW_WEEK_COUNTDOWN" class="hunt-rail-card week-countdown group relative overflow-hidden rounded-2xl border border-white/10 bg-surface-elevated p-4 transition-colors duration-500 hover:border-white/20 hover:bg-surface-elevated-hover" aria-label="Cierre semanal">
        <p class="flex items-center gap-2 text-[9px] font-sans font-medium tracking-[0.18em] uppercase text-neutral-400">
          <span class="inline-block w-1.5 h-1.5 rounded-full bg-accent-cyan"></span>
          {{ huntT?.week_close }}
        </p>

        <div class="mt-3 flex items-end gap-2.5 font-serif tracking-tight text-white" role="timer" aria-live="off">
          <div v-for="unit in countdownUnits" :key="unit.label" class="flex items-baseline gap-0.5">
            <span class="week-digit text-[2rem] leading-[0.9] font-normal" :class="{ 'week-digit--live': unit.label === 's' }">{{ unit.value }}</span>
            <span class="text-[10px] font-sans font-extralight tracking-[0.12em] text-neutral-400 uppercase">{{ unit.label }}</span>
          </div>
        </div>

        <div class="week-progress mt-3.5 h-px w-full bg-white/10 overflow-hidden" aria-hidden="true">
          <div class="week-progress-bar h-full" :style="{ width: `${weekProgress}%` }"></div>
        </div>

        <NuxtLink :to="localePath('/hunt/all')" class="mt-3 flex items-center justify-between gap-2 text-[10px] font-sans font-extralight tracking-[0.08em] text-neutral-300 transition-colors duration-500 hover:text-white">
          <span>{{ noLaunchesThisWeek ? huntT?.week_first_launch : huntT?.week_launches_link }}</span>
          <span aria-hidden="true" class="text-accent-cyan transition-transform duration-500 group-hover:translate-x-1">→</span>
        </NuxtLink>
      </section>

      <!-- 2. Anuncio 11: justo encima de "Ganadores anteriores" -->
      <div v-if="isRail && sideSlots[0]" class="ad-rail-slot">
        <AdCard v-if="!sideSlots[0].isAvailable && sideSlots[0].ad" v-bind="sideSlots[0].ad" :position="sideSlots[0].position" :ad-id="sideSlots[0].ad?.id" :slot-price="sideSlots[0].nextPrice" placement="right_rail" rail />
        <AdEmptyCard v-else :position="sideSlots[0].position" :price="sideSlots[0].currentPrice" placement="right_rail" rail @click="onEmptySlotClick" />
      </div>

      <!-- 2. Ganadores anteriores (Hunt): ganador de cada uno de los últimos días con lanzamientos -->
      <section v-if="winners.length" class="hunt-rail-card rounded-2xl border border-white/10 bg-[#131316] p-4 flex flex-col">
        <div class="flex items-baseline justify-between gap-2 pb-3 border-b border-white/10">
          <h2 class="min-w-0 truncate whitespace-nowrap text-[11px] font-medium text-white tracking-tight leading-snug">
            {{ huntT?.winners_title }}
          </h2>
          <NuxtLink :to="localePath('/hunt/all')" class="text-[9px] whitespace-nowrap font-sans font-bold tracking-[0.14em] uppercase text-[#00D4FF] hover:text-white transition-colors shrink-0">
            {{ huntT?.view_all }}
          </NuxtLink>
        </div>

        <ol class="mt-3.5 space-y-[13px]">
          <li v-for="(item, index) in winners.slice(0, 5)" :key="item.entryId" class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-[11.5px] font-mono tabular-nums text-neutral-400 w-4 text-center shrink-0">
                #{{ index + 1 }}
              </span>
              <div class="w-[29.5px] h-[29.5px] rounded-lg bg-[#030305] border border-white/10 flex items-center justify-center shrink-0 overflow-hidden">
                <SaasLogo :src="item.logoUrl" :alt="item.name" :initial="item.name?.[0] || 'S'" size="sm" :website-url="item.websiteUrl" />
              </div>
              <NuxtLink :to="localePath(`/saas/${item.slug}`)" class="text-[12.5px] font-normal text-neutral-200 hover:text-[#00D4FF] transition-colors truncate">
                {{ item.name }}
              </NuxtLink>
            </div>
            <div class="flex items-center gap-0.5 text-[11.5px] font-mono tabular-nums text-[#34d399] shrink-0">
              <span>▲</span>
              <span>{{ item.score }}</span>
            </div>
          </li>
        </ol>
      </section>


      <!-- 4. Mundial: top países por facturación -->
      <WorldRankingRailCard v-if="showWorldCard" :title="huntT?.world_rail_title ?? ''" :view-all-label="huntT?.view_all ?? ''" />

      <!-- 4b. Anuncio 12 (fuera de /hunt): justo encima de "Categorías populares". En /hunt el 12 va al riel izquierdo y este hueco no se pinta. -->
      <div v-if="isRail && sideSlots[1]" class="ad-rail-slot">
        <AdCard v-if="!sideSlots[1].isAvailable && sideSlots[1].ad" v-bind="sideSlots[1].ad" :position="sideSlots[1].position" :ad-id="sideSlots[1].ad?.id" :slot-price="sideSlots[1].nextPrice" placement="right_rail" rail />
        <AdEmptyCard v-else :position="sideSlots[1].position" :price="sideSlots[1].currentPrice" placement="right_rail" rail @click="onEmptySlotClick" />
      </div>

      <!-- 5. Categorías populares por visitas -->
      <PopularCategoriesCard :title="huntT?.popular_categories_title ?? ''" :view-all-label="huntT?.view_all ?? ''" />

      <!-- 6. Estadísticas globales -->
      <StatsRailCard
        v-if="showStatsCard"
        :class="{ 'order-2': !isRail }"
        :title="huntT?.stats_rail_title ?? ''"
        :view-all-label="huntT?.view_all ?? ''"
        :labels="{ revenue: huntT?.stats_rail_revenue ?? '', revenueHint: huntT?.stats_rail_revenue_hint ?? '', startups: huntT?.stats_rail_startups ?? '', viewsWeek: huntT?.stats_rail_views_week ?? '', huntWeek: huntT?.stats_rail_hunt_week ?? '' }"
      />

      <!-- 7. Canal oficial (Telegram) -->
      <section :class="{ 'order-4': !isRail }" class="group hunt-rail-card rounded-2xl border border-white/10 bg-surface-elevated p-4 text-center flex flex-col items-center justify-center transition-colors duration-500 hover:border-white/20 hover:bg-surface-elevated-hover">
        <div class="w-8 h-8 rounded-lg bg-surface-dark border border-white/10 flex items-center justify-center mb-2">
          <svg viewBox="0 0 240 240" class="w-5 h-5" aria-hidden="true">
            <circle cx="120" cy="120" r="120" fill="#229ED9" />
            <path fill="#FFFFFF" d="M81.2 119.4c20.5-8.9 34.2-14.8 41.1-17.7 19.6-8.1 23.6-9.5 26.3-9.6.6 0 1.9.1 2.7.8.7.6.9 1.4 1 2 .1.6.2 1.9.1 2.9-1.1 11.4-5.8 39-8.2 51.8-1 5.4-3 7.2-4.9 7.4-4.2.4-7.4-2.8-11.4-5.4-6.3-4.2-9.9-6.8-16-10.9-7.1-4.7-2.5-7.3 1.6-11.5 1.1-1.1 19.4-17.8 19.7-19.3.1-.2.1-.9-.3-1.3-.4-.4-1-.3-1.5-.2-.6.1-10.5 6.7-29.7 19.6-2.8 1.9-5.4 2.9-7.7 2.8-2.5-.1-7.4-1.4-11-2.6-4.4-1.4-7.9-2.2-7.6-4.6.2-1.3 2-2.6 5.3-4z" />
          </svg>
        </div>
        <h3 class="font-serif text-base font-bold text-white tracking-tight leading-snug">{{ huntT?.telegram_title }}</h3>
        <p class="text-[11px] font-extralight text-neutral-400 tracking-[0.08em] mt-1 leading-snug">
          {{ huntT?.telegram_desc }}
        </p>
        <a
          :href="TELEGRAM_URL"
          target="_blank"
          rel="noopener noreferrer"
          class="group/cta mt-3 w-full flex items-center justify-center gap-2 rounded-full bg-white text-black px-4 py-2 text-[10px] font-bold uppercase tracking-widest transition-all duration-700 hover:scale-[1.03] hover:shadow-[0_0_15px_rgba(255,255,255,0.5),0_0_30px_rgba(0,212,255,0.3),0_0_45px_rgba(0,212,255,0.1)]"
        >
          <span>{{ huntT?.telegram_cta }}</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="transition-transform duration-500 group-hover/cta:translate-x-1" aria-hidden="true">
            <line x1="5" y1="12" x2="19" y2="12"></line>
            <polyline points="12 5 19 12 12 19"></polyline>
          </svg>
        </a>
      </section>

      <!-- 5b. Acceso directo a Hunt (rail y móvil; se oculta dentro de /hunt) -->
      <NuxtLink
        v-if="!onHuntRoute"
        :to="localePath('/hunt/all')"
        :class="{ 'order-3': !isRail }"
        class="hunt-rail-card group relative flex items-center gap-3 rounded-2xl border border-white/10 bg-surface-elevated p-4 transition-colors duration-500 hover:border-white/20 hover:bg-surface-elevated-hover"
      >
        <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-surface-dark text-accent-cyan" aria-hidden="true">
          <Rocket :size="16" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block font-serif text-base font-bold text-white tracking-tight leading-snug">{{ huntT?.rail_hunt_title }}</span>
          <span class="mt-1 block text-[11px] font-extralight text-neutral-400 tracking-[0.08em] leading-snug">{{ huntT?.rail_hunt_desc }}</span>
        </span>
        <ArrowRight :size="16" class="shrink-0 text-accent-cyan transition-transform duration-500 group-hover:translate-x-1" aria-hidden="true" />
      </NuxtLink>

      <!-- 6. Mira más startups (solo en la ficha /saas/[slug]) -->
      <MoreStartupsRailCard :class="{ 'order-5 sm:col-span-2': !isRail }" />
    </div>
  </aside>
</template>

<style scoped>
.ad-rail-slot { aspect-ratio: 277 / 153; container-type: inline-size; flex-shrink: 0; }
/* Variante inline (< xl): bloque en el flujo de la página. En escritorio no se muestra. */
.ads-right-rail--inline { display: block; padding: 0; margin-block: 0 32px; }
.ads-right-rail--inline .ads-right-stack { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-items: stretch; }
.ads-right-rail--inline .week-countdown { display: flex; flex-direction: column; justify-content: space-between; }
@media (min-width: 640px) {
  .ads-right-rail--inline .ads-right-stack { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
/* Variante rail: solo escritorio. */
.ads-right-rail--rail { display: none; }
.ad-cta-slot { height: 92px; flex-shrink: 0; position: sticky; top: 12px; z-index: 30; }
.ad-cta-slot :deep(.ad-cta--rail) { flex-direction: row; justify-content: flex-start; text-align: left; gap: 0.875rem; padding: 0 1.5rem; }
.ad-cta-slot :deep(.ad-cta--rail > div) { align-items: flex-start; }
.ad-cta-slot :deep(.ad-cta) { opacity: 1; }
.ad-cta-slot :deep(.ad-cta--rail .ad-cta__icon) { width: 1.25rem; height: 1.25rem; }
.ad-cta-slot :deep(.ad-cta--rail .ad-cta__title) { font-size: 0.875rem; line-height: 1.125rem; font-weight: 600; color: #ffffff; }
.ad-cta-slot :deep(.ad-cta--rail .ad-cta__sub) { font-size: 0.6875rem; line-height: 0.9375rem; color: rgba(255, 255, 255, 0.85); }
@media (min-width: 1280px) {
  .ads-right-rail--inline { display: none; }
  .ads-right-rail--rail { position: absolute; top: 0; bottom: 0; right: 0; z-index: 20; width: var(--right-rail-width); display: flex; flex-direction: column; overflow: visible; padding: 12px 16px 48px 6px; }
  .ads-right-rail--rail .ads-right-stack { height: 100%; display: flex; flex-direction: column; gap: calc(clamp(8px, 1.4dvh, 20px) + 5px); }
}
.week-countdown { animation: week-reveal 1.2s cubic-bezier(.16, 1, .3, 1) both; }
.week-digit { font-variant-numeric: lining-nums tabular-nums; font-feature-settings: 'lnum' 1, 'tnum' 1; }
.week-digit--live { color: #00D4FF; text-shadow: 0 0 14px rgba(0, 212, 255, 0.45); }
.week-progress-bar { background: linear-gradient(90deg, rgba(0, 212, 255, 0.15), #00D4FF); box-shadow: 0 0 10px rgba(0, 212, 255, 0.5); transition: width 1s linear; }
@keyframes week-reveal { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
@media (prefers-reduced-motion: reduce) { .week-countdown { animation: none; } .week-progress-bar { transition: none; } }
</style>
