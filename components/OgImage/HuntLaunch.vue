<script setup lang="ts">
import { computed } from 'vue'
import { safePublicHttpsUrl } from '~/utils/safeUrl'

// Island OG de Facto Hunt (1200x630, Satori). Recibe props ya normalizadas por
// `normalizeHuntOgProps` (modules/hunt/utils/og-card.ts); aun así se protege de NaN.
const props = defineProps<{
  name?: string
  initial?: string
  votes?: number
  logoUrl?: string
  tagline?: string
  position?: number
  period?: 'day' | 'week'
  ratingAverage?: string
  ratingCount?: number
  screenshotUrl?: string
}>()

const safeCount = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}
const votesText = computed(() => safeCount(props.votes).toLocaleString('es-ES'))
const votesLabel = computed(() => safeCount(props.votes) === 1 ? 'voto' : 'votos')
const positionNumber = computed(() => safeCount(props.position))
const positionLabel = computed(() => props.period === 'week' ? 'de la semana' : 'del día')
const initial = computed(() => (props.initial || props.name?.trim().charAt(0) || 'S').toUpperCase())
const hasRating = computed(() => !!props.ratingAverage && safeCount(props.ratingCount) > 0)
const ratingCountText = computed(() => {
  const n = safeCount(props.ratingCount)
  return `${n.toLocaleString('es-ES')} ${n === 1 ? 'valoración' : 'valoraciones'}`
})
</script>

<template>
  <div class="w-full h-full flex flex-col justify-between bg-[#06070a] text-white px-[64px] py-[52px] relative font-sans">
    <!-- Top Bar -->
    <div class="w-full flex flex-row items-center justify-between">
      <div class="flex flex-row items-center">
        <div class="w-8 h-8 rounded-lg bg-white flex items-center justify-center mr-3">
          <span class="text-black font-black text-xl leading-none">f</span>
        </div>
        <span class="text-white tracking-[0.2em] font-bold text-[14px]">FACTOSAAS.COM</span>
      </div>
      <div class="bg-[#00D4FF]/10 border border-[#00D4FF]/30 rounded-full px-5 py-1.5 flex flex-row items-center">
        <div class="w-2 h-2 rounded-full bg-[#00D4FF] mr-2.5"></div>
        <span class="text-[#00D4FF] text-xs font-bold tracking-widest uppercase">FACTO HUNT</span>
      </div>
    </div>

    <!-- Main -->
    <div class="w-full flex flex-row items-center justify-between">
      <!-- Left: Hunt card -->
      <div class="w-[640px] flex flex-col items-start">
        <div class="w-full flex flex-row items-center">
          <div class="w-[112px] h-[112px] rounded-[26px] overflow-hidden border border-white/15 bg-[#030305] flex items-center justify-center mr-6 flex-shrink-0 relative">
            <div style="position: absolute; top: 0; left: 0; width: 112px; height: 112px; display: flex; align-items: center; justify-content: center;">
              <span class="font-black text-[#00D4FF]" style="font-size: 52px; line-height: 52px;">{{ initial }}</span>
            </div>
            <img v-if="safePublicHttpsUrl(logoUrl)" :src="safePublicHttpsUrl(logoUrl) ?? ''" width="112" height="112" class="absolute top-0 left-0 w-[112px] h-[112px] object-cover object-center" />
          </div>
          <div class="flex flex-col w-[500px]">
            <span class="text-white font-extrabold text-[52px] tracking-tight leading-none">{{ name || 'Startup' }}</span>
            <div class="flex flex-row items-center mt-4">
              <div v-if="positionNumber > 0" class="flex flex-row items-center rounded-lg border border-[#00D4FF]/40 bg-[#00D4FF]/10 px-3 py-1 mr-3">
                <span class="text-[#00D4FF] font-black text-[20px] leading-none">#{{ positionNumber }}</span>
                <span class="text-[#7fe9ff] text-[15px] font-semibold ml-2 leading-none">{{ positionLabel }}</span>
              </div>
              <div v-if="hasRating" class="flex flex-row items-center rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1">
                <span class="text-white font-bold text-[20px] leading-none">{{ ratingAverage }}</span>
                <span class="text-[#facc15] font-bold text-[16px] leading-none ml-1">/ 5</span>
                <span class="text-neutral-400 text-[15px] ml-2 leading-none">{{ ratingCountText }}</span>
              </div>
            </div>
          </div>
        </div>
        <p v-if="tagline" class="w-[620px] mt-8 text-neutral-300 text-[28px] leading-snug font-normal">{{ tagline }}</p>
      </div>

      <!-- Right: votes + first screenshot -->
      <div class="w-[380px] flex flex-col items-stretch flex-shrink-0">
        <div class="w-[380px] flex flex-col items-center justify-center rounded-[28px] border border-[#00D4FF]/35 bg-[#00D4FF]/[0.07] py-6">
          <div class="flex flex-row items-center">
            <div style="width: 0; height: 0; border-left: 26px solid transparent; border-right: 26px solid transparent; border-bottom: 36px solid #00D4FF; margin-right: 18px;"></div>
            <span class="text-[#00D4FF] font-black tracking-tight" style="font-size: 104px; line-height: 104px;">{{ votesText }}</span>
          </div>
          <span class="text-neutral-300 text-[18px] font-bold tracking-[0.3em] uppercase mt-2">{{ votesLabel }}</span>
        </div>
        <div v-if="safePublicHttpsUrl(screenshotUrl)" class="w-[380px] h-[150px] mt-5 rounded-[20px] overflow-hidden border border-white/10 flex">
          <img :src="safePublicHttpsUrl(screenshotUrl) ?? ''" width="380" height="214" class="w-[380px] h-[214px] object-cover object-top" />
        </div>
      </div>
    </div>

    <!-- Footer -->
    <div class="w-full flex flex-row items-center justify-between text-neutral-400 text-xs pt-4 border-t border-white/[0.06]">
      <div class="flex flex-row items-center">
        <div style="width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-bottom: 9px solid #00D4FF; margin-right: 8px;"></div>
        <span>Vota en factosaas.com/hunt</span>
      </div>
      <span class="tracking-wider">factosaas.com</span>
    </div>
  </div>
</template>
