<script setup lang="ts">
withDefaults(defineProps<{ count?: number }>(), { count: 5 })
</script>

<template>
  <div class="space-y-[14px]" role="status" aria-live="polite" aria-busy="true">
    <span class="sr-only">Cargando…</span>
    <div
      v-for="index in count"
      :key="index"
      class="hunt-skeleton-card flex items-center gap-3 sm:gap-5 rounded-2xl border border-white/10 bg-surface-home-card px-3.5 sm:px-5 py-4 sm:py-[22.5px]"
      :style="{ animationDelay: `${index * 90}ms` }"
    >
      <div class="skel w-14 h-14 sm:w-16 sm:h-16 rounded-xl shrink-0" />
      <div class="min-w-0 flex-1 space-y-2.5">
        <div class="skel h-4 w-2/5 rounded-md" />
        <div class="skel h-3.5 w-4/5 rounded-md" />
        <div class="skel h-4 w-1/4 rounded-md hidden sm:block" />
      </div>
      <div class="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <div class="skel hidden sm:block w-14 h-14 rounded-xl" />
        <div class="skel w-12 h-12 sm:w-14 sm:h-14 rounded-xl" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.skel {
  background: linear-gradient(100deg, rgba(255,255,255,0.04) 30%, rgba(255,255,255,0.09) 50%, rgba(255,255,255,0.04) 70%);
  background-size: 200% 100%;
  animation: skel-shimmer 1.4s ease-in-out infinite;
}
@keyframes skel-shimmer {
  0% { background-position: 120% 0; }
  100% { background-position: -120% 0; }
}
@media (prefers-reduced-motion: reduce) {
  .skel { animation: none; }
}
</style>
