<script setup lang="ts">
import GlobalBreadcrumb from '~/ui/components/GlobalBreadcrumb.vue'
import HuntListSection from '~/modules/hunt/sections/HuntListSection.vue'
import type { HuntListResponse } from '~/modules/hunt/types'
import es from '~/modules/hunt/locales/es.json'
import en from '~/modules/hunt/locales/en.json'

defineI18nRoute({ paths: { es: '/hunt', en: '/hunt' } })
const { t, locale } = useLanguage({ es, en })
const runtimeConfig = useRuntimeConfig()
if (import.meta.server && !runtimeConfig.huntEnabled) {
  throw createError({ statusCode: 404, statusMessage: 'Not found' })
}
// lazy: la navegación cliente es inmediata y la lista muestra un skeleton mientras llega la API
// (en SSR los datos siguen resolviéndose en servidor, así que el SEO no cambia).
const { data, error, status } = await useFetch<HuntListResponse>('/api/hunt/list', { key: 'hunt-list-initial', query: { period: 'today', limit: 20 }, lazy: true })
// Solo para numerar las semanas (Semana 1 = semana del primer lanzamiento); no bloquea nada.
const { data: meta } = useFetch<{ firstLaunchDate: string | null }>('/api/hunt/meta', { key: 'hunt-meta', lazy: true, server: false })
watch(error, (value) => {
  if (value?.statusCode === 404) showError({ statusCode: 404, statusMessage: 'Not found' })
}, { immediate: true })

useSeoMeta({
  title: () => t.value?.seo_title,
  description: () => t.value?.seo_description,
  ogTitle: () => t.value?.seo_title,
  ogDescription: () => t.value?.seo_description
})
useHead(() => ({
  script: data.value ? [{ type: 'application/ld+json', innerHTML: JSON.stringify({
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: t.value?.title,
    mainEntity: { '@type': 'ItemList', itemListElement: data.value.items.map(item => ({ '@type': 'ListItem', position: item.position, url: `https://www.factosaas.com${locale.value === 'en' ? '/en' : ''}/saas/${item.slug}`, name: item.name })) }
  }) }] : []
}))
</script>

<template>
  <main class="min-h-screen bg-[#030305] text-white overflow-x-clip relative isolate pt-8 sm:pt-12 pb-24 px-4 sm:px-6 [overflow-anchor:none]">
    <div class="pointer-events-none absolute inset-x-0 top-0 -z-10 flex justify-center">
      <div class="w-[80vw] h-[80vw] max-w-[800px] max-h-[800px] bg-[#00D4FF]/5 rounded-full blur-[120px] opacity-40" />
    </div>

    <div class="w-full mx-auto">
      <div class="mb-6">
        <GlobalBreadcrumb :items="[{ label: t?.title || 'Hunt' }]" />
      </div>

      <HuntListSection :initial="data ?? null" :loading="status === 'pending'" :failed="Boolean(error) && error?.statusCode !== 404" :first-launch-date="meta?.firstLaunchDate" />
    </div>
  </main>
</template>
