<script setup lang="ts">
import GlobalBreadcrumb from '~/ui/components/GlobalBreadcrumb.vue'
import HuntAllSection from '~/modules/hunt/sections/HuntAllSection.vue'
import type { HuntListResponse } from '~/modules/hunt/types'
import es from '~/modules/hunt/locales/es.json'
import en from '~/modules/hunt/locales/en.json'

defineI18nRoute({ paths: { es: '/hunt/all', en: '/hunt/all' } })
const { t } = useLanguage({ es, en })
const runtimeConfig = useRuntimeConfig()
if (import.meta.server && !runtimeConfig.huntEnabled) {
  throw createError({ statusCode: 404, statusMessage: 'Not found' })
}

// lazy: la navegación cliente es inmediata y la lista muestra un skeleton mientras llega la API.
const { data, error, status } = await useFetch<HuntListResponse>('/api/hunt/list', {
  key: 'hunt-all',
  query: { period: 'all', limit: 20 },
  lazy: true
})
watch(error, (value) => {
  if (value?.statusCode === 404) showError({ statusCode: 404, statusMessage: 'Not found' })
}, { immediate: true })

useSeoMeta({
  title: () => t.value?.all_seo_title,
  description: () => t.value?.all_seo_description,
  ogTitle: () => t.value?.all_seo_title,
  ogDescription: () => t.value?.all_seo_description
})
</script>

<template>
  <main class="min-h-screen bg-[#030305] text-white overflow-x-clip relative isolate pt-8 sm:pt-12 pb-24 px-4 sm:px-6 [overflow-anchor:none]">
    <div class="pointer-events-none absolute inset-x-0 top-0 -z-10 flex justify-center">
      <div class="w-[80vw] h-[80vw] max-w-[800px] max-h-[800px] bg-[#00D4FF]/5 rounded-full blur-[120px] opacity-40" />
    </div>

    <div class="w-full mx-auto">
      <div class="mb-6">
        <GlobalBreadcrumb :items="[{ label: 'Hunt', to: '/hunt' }, { label: t?.all_eyebrow || '' }]" />
      </div>
      <HuntAllSection :initial="data ?? null" :loading="status === 'pending'" :failed="Boolean(error) && error?.statusCode !== 404" />
    </div>
  </main>
</template>
