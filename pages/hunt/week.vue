<script setup lang="ts">
import GlobalBreadcrumb from '~/ui/components/GlobalBreadcrumb.vue'
import HuntWeekSection from '~/modules/hunt/sections/HuntWeekSection.vue'
import type { HuntListResponse } from '~/modules/hunt/types'
import es from '~/modules/hunt/locales/es.json'
import en from '~/modules/hunt/locales/en.json'
import { bogotaDate, mondayOf, resolveWeekStart } from '~/modules/hunt/utils/week'

defineI18nRoute({ paths: { es: '/hunt/week', en: '/hunt/week' } })
const { t } = useLanguage({ es, en })
const route = useRoute()
const runtimeConfig = useRuntimeConfig()
if (import.meta.server && !runtimeConfig.huntEnabled) {
  throw createError({ statusCode: 404, statusMessage: 'Not found' })
}

const today = bogotaDate()
const currentWeekStart = mondayOf(today)
const weekStart = computed(() => resolveWeekStart(route.query.start, today))
// lazy: cambiar de semana o entrar a la página no bloquea la navegación; se muestra un skeleton.
const { data, error, status } = await useFetch<HuntListResponse>('/api/hunt/list', {
  key: computed(() => `hunt-week-${weekStart.value}`),
  query: computed(() => ({ period: 'week', start: weekStart.value, limit: 50 })),
  watch: [weekStart],
  lazy: true
})
watch(error, (value) => {
  if (value?.statusCode === 404) showError({ statusCode: 404, statusMessage: 'Not found' })
}, { immediate: true })
// Se recuerda entre cambios de semana para que las pastillas no parpadeen mientras carga.
const firstWeekStart = ref(currentWeekStart)
watch(() => data.value?.firstLaunchDate, (first) => {
  if (first) firstWeekStart.value = mondayOf(first)
}, { immediate: true })

useSeoMeta({
  title: () => t.value?.week_seo_title,
  description: () => t.value?.week_seo_description,
  ogTitle: () => t.value?.week_seo_title,
  ogDescription: () => t.value?.week_seo_description
})
</script>

<template>
  <main class="min-h-screen bg-[#030305] text-white overflow-x-clip relative isolate pt-8 sm:pt-12 pb-24 px-4 sm:px-6 [overflow-anchor:none]">
    <div class="pointer-events-none absolute inset-x-0 top-0 -z-10 flex justify-center">
      <div class="w-[80vw] h-[80vw] max-w-[800px] max-h-[800px] bg-[#00D4FF]/5 rounded-full blur-[120px] opacity-40" />
    </div>

    <div class="w-full mx-auto">
      <div class="mb-6">
        <GlobalBreadcrumb :items="[{ label: t?.week_eyebrow || '' }]" />
      </div>

      <HuntWeekSection
        :initial="data ?? null"
        :loading="status === 'pending'"
        :failed="Boolean(error) && error?.statusCode !== 404"
        :week-start="weekStart"
        :current-week-start="currentWeekStart"
        :first-week-start="firstWeekStart"
      />
    </div>
  </main>
</template>
