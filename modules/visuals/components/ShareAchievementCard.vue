<script setup lang="ts">
import es from '../locales/es.json'
import en from '../locales/en.json'

const { t } = useLanguage({ es, en })

defineProps<{
  revenueDisplay: string
  viewsDisplay: string
}>()
</script>

<template>
  <div class="rounded-2xl p-4 border border-white/10 bg-surface-elevated flex items-center justify-center gap-6 relative overflow-hidden">
    <!-- Left: Facturado -->
    <div class="flex-1 flex flex-col items-center">
      <span class="text-2xl font-serif font-bold text-white tracking-tight">
        {{ revenueDisplay }}
      </span>
      <span class="text-[10px] font-sans font-extralight text-neutral-300 uppercase tracking-widest mt-1">
        {{ t.share_achievement.billed }}
      </span>
    </div>

    <!-- Vertical Divider -->
    <div class="w-px h-9 bg-white/10"></div>

    <!-- Right: Visitas Reales -->
    <div class="flex-1 flex flex-col items-center">
      <span class="text-2xl font-serif font-bold text-white tracking-tight">
        {{ viewsDisplay }}
      </span>
      <span class="text-[10px] font-sans font-extralight text-neutral-300 uppercase tracking-widest mt-1">
        {{ t.share_achievement.real_views }}
      </span>
    </div>
  </div>
</template>
