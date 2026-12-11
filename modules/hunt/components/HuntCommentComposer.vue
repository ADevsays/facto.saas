<script setup lang="ts">
import type { HuntCommentCreatedResponse } from '../types'
import HuntStarRating from './HuntStarRating.vue'
import es from '../locales/es.json'
import en from '../locales/en.json'
import { huntErrorMessage } from '../utils/error-message'
import { useHuntAuthGate } from '../composables/useHuntAuthGate'

// Textarea de ancho completo. Comentar (y la valoración opcional) requiere cuenta: sin sesión, al hacer clic
// o enviar se abre el login OTP y, al verificar, el envío continúa con el texto intacto.
const props = defineProps<{ entryId: string; parentId?: string | null; showRating?: boolean; initialRating?: number | null; threadHint?: boolean; placeholder?: string; autofocus?: boolean }>()
const emit = defineEmits<{ submitted: [created: HuntCommentCreatedResponse]; cancel: [] }>()
const { t } = useLanguage({ es, en })
const { $posthog } = useNuxtApp()
const { isAuthenticated, requireAuth } = useHuntAuthGate(() => ({ title: t.value?.login_title, description: t.value?.login_description }))
const field = ref<HTMLTextAreaElement | null>(null)
const body = ref('')
const rating = ref<number | null>(props.initialRating ?? null)
const busy = ref(false)
const error = ref('')
watch(() => props.initialRating, value => { if (rating.value === null) rating.value = value ?? null })
onMounted(() => { if (props.autofocus) field.value?.focus() })

function onFieldFocus() {
  if (!isAuthenticated.value) requireAuth(() => { field.value?.focus() })
}

async function send() {
  if (busy.value) return
  if (body.value.trim().length < 2) return
  if (!requireAuth(send)) return
  busy.value = true
  error.value = ''
  try {
    const created = await $fetch<HuntCommentCreatedResponse>(`/api/hunt/entries/${props.entryId}/comments`, {
      method: 'POST',
      body: { body: body.value, parentId: props.parentId ?? null, rating: props.showRating ? (rating.value ?? undefined) : undefined }
    })
    // Nunca se envía el cuerpo del comentario a analítica.
    $posthog?.capture('hunt_comment_created', { entry_id: props.entryId, depth: created.depth, status: created.status, has_rating: Boolean(created.rating) })
    body.value = ''
    emit('submitted', created)
  } catch (cause: any) {
    if (cause?.data?.data?.code === 'account_required' || cause?.data?.code === 'account_required') requireAuth(send)
    error.value = huntErrorMessage(cause, t.value || {})
  } finally { busy.value = false }
}
</script>

<template>
  <form class="space-y-3" @submit.prevent="send">
    <label class="sr-only" :for="`hunt-composer-${parentId || 'root'}`">{{ t?.composer_label }}</label>
    <textarea
      :id="`hunt-composer-${parentId || 'root'}`" ref="field" v-model="body" required minlength="2" maxlength="2000" :rows="parentId ? 3 : 5"
      :placeholder="placeholder || t?.composer_placeholder"
      class="block w-full resize-y rounded-2xl border border-white/10 bg-surface-dark px-4 py-3 text-sm text-white outline-none placeholder:text-neutral-500 focus:border-[#00D4FF]/50"
      @focus="onFieldFocus" @click="onFieldFocus"
    />
    <p v-if="threadHint" class="text-xs text-neutral-400">{{ t?.founder_thread_hint }}</p>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <HuntStarRating v-if="showRating" v-model="rating" :disabled="busy" />
      <span v-else />
      <div class="flex items-center gap-2">
        <button v-if="parentId" type="button" class="rounded-full px-4 py-2 text-xs text-neutral-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan" @click="emit('cancel')">{{ t?.cancel }}</button>
        <button type="submit" :disabled="busy" class="rounded-full bg-white px-5 py-2.5 text-xs font-bold uppercase tracking-widest text-black transition-all duration-500 hover:scale-[1.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan disabled:opacity-50">{{ busy ? t?.sending : t?.comment }}</button>
      </div>
    </div>
    <p v-if="error" role="alert" class="text-xs text-rose-300">{{ error }}</p>
  </form>
</template>
