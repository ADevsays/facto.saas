<script setup lang="ts">
// Página técnica de la OG de Facto Hunt. No es una ficha paralela: solo existe para
// que nuxt-og-image renderice `/__og-image__/image/hunt/og/<slug>/og.png` (avisos de
// Telegram). Las personas que lleguen aquí se envían a la ficha canónica `/saas/[slug]`.
import { useRoute } from 'nuxt/app'
import { computed } from 'vue'
import type { HuntOgProps } from '~/modules/hunt/utils/og-card'

definePageMeta({ pageTransition: false })

const route = useRoute()
const slug = computed(() => String(route.params.slug || ''))
const localePath = useLocalePath()

const { data: og, error } = await useFetch<HuntOgProps>(() => `/api/hunt/og/${encodeURIComponent(slug.value)}`, {
  key: () => `hunt-og-${slug.value}`,
  server: true
})

if (import.meta.server && error.value) {
  setResponseStatus(useRequestEvent()!, Number((error.value as any).statusCode) || 404)
}

useSeoMeta({ robots: 'noindex, nofollow, noarchive', title: () => og.value?.name ? `${og.value.name} | Facto Hunt` : 'Facto Hunt' })

if (import.meta.server && og.value) {
  // Props ya normalizadas por la API (sin NaN ni opcionales nulos).
  defineOgImageComponent('HuntLaunch', { ...og.value })
}

if (import.meta.client && slug.value) {
  await navigateTo(localePath(`/saas/${slug.value}`), { replace: true })
}
</script>

<template>
  <div class="min-h-screen bg-[#030305] flex items-center justify-center">
    <NuxtLink :to="localePath(`/saas/${slug}`)" class="text-xs text-cyan-500 uppercase tracking-widest border border-cyan-500/30 rounded-full px-4 py-2">
      {{ og?.name || 'Facto Hunt' }}
    </NuxtLink>
  </div>
</template>
