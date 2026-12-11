<script setup lang="ts">
import AdminLogin from '~/modules/admin/components/AdminLogin.vue'
import DashboardHeader from '~/modules/admin/components/DashboardHeader.vue'
import { useAdminAuth } from '~/modules/admin/composables/useAdminAuth'
import es from '../locales/es.json'
import en from '../locales/en.json'

interface ReviewItem { id: string; body: string; author_name: string; created_at: string; moderation_reason: string | null; hunt_entries: { saas_entries: { name: string; slug: string } } }
const { isAuthenticated, init, login, logout, getHeaders } = useAdminAuth()
const { t } = useLanguage({ es, en })
const items = ref<ReviewItem[]>([])
const loading = ref(false)
const errorMessage = ref('')
const loginError = ref('')
const checking = ref(true)
const busyId = ref('')

async function load(): Promise<boolean> {
  loading.value = true
  errorMessage.value = ''
  try {
    items.value = await $fetch<ReviewItem[]>('/api/admin/hunt/comments', { headers: getHeaders() })
    return true
  } catch (cause: any) {
    if (cause?.statusCode === 401 || cause?.data?.statusCode === 401) return false
    errorMessage.value = t.value?.admin_error || ''
    return true
  } finally { loading.value = false }
}
async function handleLogin(key: string) {
  login(key)
  const valid = await load()
    if (!valid) { logout(); loginError.value = t.value?.admin_login_error || '' }
}
async function decide(item: ReviewItem, status: 'published' | 'hidden' | 'deleted') {
  busyId.value = item.id
  try {
    await $fetch('/api/admin/hunt/comments', { method: 'PATCH', headers: getHeaders(), body: { commentId: item.id, status } })
    items.value = items.value.filter(row => row.id !== item.id)
  } catch { errorMessage.value = t.value?.admin_action_error || '' }
  finally { busyId.value = '' }
}
onMounted(async () => { init(); if (isAuthenticated.value) await load(); checking.value = false })
</script>

<template>
  <div class="min-h-screen bg-[#030305] font-sans">
    <div v-if="checking" class="fixed inset-0 grid place-items-center bg-[#030305] text-xs text-neutral-500">{{ t?.admin_verify }}</div>
    <AdminLogin v-else-if="!isAuthenticated" :error="loginError" @login="handleLogin" />
    <main v-else class="mx-auto max-w-5xl px-5 py-10 sm:px-8">
      <DashboardHeader :title="t?.admin_title" :loading="loading" @refresh="load" @logout="logout" />
      <p v-if="errorMessage" role="alert" class="my-5 text-sm text-rose-200">{{ errorMessage }}</p>
      <div v-if="loading" class="mt-8 h-48 animate-pulse rounded-3xl bg-white/5" />
      <p v-else-if="!items.length" class="mt-10 text-sm text-neutral-500">{{ t?.admin_empty }}</p>
      <section v-else class="mt-8 space-y-4">
        <article v-for="item in items" :key="item.id" class="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <p class="text-xs text-cyan-100">{{ item.hunt_entries.saas_entries.name }} · {{ item.author_name }}</p>
          <p class="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-neutral-200">{{ item.body }}</p>
          <p v-if="item.moderation_reason" class="mt-2 text-xs text-amber-200">{{ item.moderation_reason }}</p>
          <div class="mt-5 flex flex-wrap gap-2">
            <button :disabled="busyId === item.id" class="rounded-full bg-white px-4 py-2 text-xs font-semibold text-black disabled:opacity-50" @click="decide(item, 'published')">{{ t?.admin_publish }}</button>
            <button :disabled="busyId === item.id" class="rounded-full border border-amber-200/20 px-4 py-2 text-xs text-amber-100 disabled:opacity-50" @click="decide(item, 'hidden')">{{ t?.admin_hide }}</button>
            <button :disabled="busyId === item.id" class="rounded-full border border-rose-200/20 px-4 py-2 text-xs text-rose-100 disabled:opacity-50" @click="decide(item, 'deleted')">{{ t?.admin_delete }}</button>
          </div>
        </article>
      </section>
    </main>
  </div>
</template>
