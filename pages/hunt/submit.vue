<script setup lang="ts">
import AddSaasModal from '~/modules/add-saas/components/AddSaasModal.vue'
import { useAddSaasModal } from '~/composables/useAddSaasModal'
import es from '~/modules/hunt/locales/es.json'
import en from '~/modules/hunt/locales/en.json'

defineI18nRoute({ paths: { es: '/hunt/submit', en: '/hunt/submit' } })
const { t } = useLanguage({ es, en })
const localePath = useLocalePath()
const config = useRuntimeConfig()
if (import.meta.server && !config.huntEnabled) throw createError({ statusCode: 404, statusMessage: 'Not found' })
useSeoMeta({ robots: 'noindex, nofollow, noarchive', title: () => t.value?.submit })
const { open } = useAddSaasModal()
const { $posthog } = useNuxtApp()
function startSubmission() { $posthog?.capture('hunt_submission_started'); open(undefined, false, false, 'hunt') }
</script>

<template>
  <main class="flex min-h-[70vh] items-center justify-center bg-[#030305] px-6 py-20 text-white">
    <section class="w-full max-w-xl rounded-3xl border border-white/10 bg-white/[0.035] p-7 sm:p-10">
      <p class="mb-3 text-[10px] uppercase tracking-[0.24em] text-cyan-200/75">Facto · Hunt</p>
      <h1 class="font-serif text-3xl">{{ t?.submit }}</h1>
      <p class="mt-4 text-sm leading-relaxed text-neutral-400">{{ t?.submit_intro }}</p>
      <div class="mt-8 flex flex-col gap-4">
        <button type="button" class="rounded-full bg-white px-5 py-3 text-sm font-semibold text-black transition hover:bg-cyan-100" @click="startSubmission">{{ t?.submit_action }}</button>
        <NuxtLink :to="localePath('/dashboard/startups')" class="text-center text-xs text-neutral-400 underline decoration-white/20 underline-offset-4 hover:text-white">{{ t?.submit_existing }}</NuxtLink>
      </div>
    </section>
    <AddSaasModal />
  </main>
</template>
