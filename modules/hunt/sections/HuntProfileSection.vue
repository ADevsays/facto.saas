<script setup lang="ts">
import type { HuntCommentsPage, HuntCommentCreatedResponse, HuntEntryDetailResponse, HuntEntrySummary } from '../types'
import HuntCommentComposer from '../components/HuntCommentComposer.vue'
import HuntCommentNodeView from '../components/HuntCommentNode.vue'
import es from '../locales/es.json'
import en from '../locales/en.json'
import { huntErrorMessage } from '../utils/error-message'
import { COMMENT_COLLAPSE_FROM, COMMENT_INDENT_CAP_DESKTOP, COMMENT_INDENT_CAP_MOBILE, buildThreadGuides, buildThreadRows, flattenThread } from '../utils/comment-thread'

// Sección social del perfil: promedio de estrellas, compositor, hilo y paginación de 20 en 20 raíces.
// Sin contador de comentarios en la UI; la evaluación (promedio) vive bajo el título del perfil. Si Hunt falla, solo esta sección muestra el reintento.
const props = defineProps<{
  summary: HuntEntrySummary
  data: HuntEntryDetailResponse | null | undefined
  pending: boolean
  error: unknown
  refresh: () => Promise<unknown> | unknown
}>()
const { t } = useLanguage({ es, en })
const root = ref<HTMLElement | null>(null)
const page = ref(0)
const pageData = ref<HuntCommentsPage | null>(null)
const pageBusy = ref(false)
const replyTo = ref<string | null>(null)
const actionError = ref('')

const comments = computed<HuntCommentsPage | null>(() => (page.value === 0 && !pageData.value ? props.data?.comments : pageData.value) ?? null)
const thread = computed(() => flattenThread(comments.value?.comments || []))
// Tope de sangría según el ancho: se actualiza tras montar (el servidor renderiza la versión de escritorio).
const cap = ref(COMMENT_INDENT_CAP_DESKTOP)
const expanded = ref(new Set<string>())
const focusId = ref<string | null>(null)
const rows = computed(() => buildThreadRows(thread.value, { expanded: expanded.value, focusId: focusId.value, cap: cap.value }))
const guides = computed(() => buildThreadGuides(rows.value.map(row => ({ ...row.comment, depth: row.viewDepth, parentId: row.comment.id === focusId.value ? null : row.comment.parentId })), cap.value))
function toggleReplies(id: string) {
  const next = new Set(expanded.value)
  if (!next.delete(id)) next.add(id)
  expanded.value = next
}
function toggleReply(row: { comment: { id: string }; viewDepth: number }) {
  replyTo.value = replyTo.value === row.comment.id ? null : row.comment.id
  // Responder a un comentario con respuestas plegadas las despliega para que la nueva se vea.
  if (replyTo.value && row.viewDepth === COMMENT_COLLAPSE_FROM && !expanded.value.has(row.comment.id)) toggleReplies(row.comment.id)
}
function openThread(id: string) { focusId.value = id; replyTo.value = null; root.value?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }
function closeThread() { focusId.value = null; replyTo.value = null }
onMounted(() => {
  const query = window.matchMedia('(min-width: 768px)')
  const apply = () => { cap.value = query.matches ? COMMENT_INDENT_CAP_DESKTOP : COMMENT_INDENT_CAP_MOBILE }
  apply()
  query.addEventListener('change', apply)
  onBeforeUnmount(() => query.removeEventListener('change', apply))
})
const entry = computed(() => props.data?.entry ?? props.summary)
const isFounder = computed(() => !!props.data?.viewer.isFounder)
const founderRootId = computed(() => comments.value?.founderRootId ?? props.data?.comments.founderRootId ?? null)
// Fundador que aún no ha escrito su comentario: se le invita a abrir la conversación con más información.
const inviteFounderComment = computed(() => isFounder.value && !founderRootId.value)
const route = useRoute()
const focusFirstComment = computed(() => inviteFounderComment.value && route.query.primer_comentario === '1')
watch(() => props.data, data => {
  if (data && focusFirstComment.value) nextTick(() => root.value?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
}, { immediate: true })
const pageCount = computed(() => comments.value?.pageCount ?? 1)

async function loadPage(next: number) {
  if (pageBusy.value || next < 0) return
  pageBusy.value = true
  actionError.value = ''
  try {
    pageData.value = await $fetch<HuntCommentsPage>(`/api/hunt/entries/${props.summary.entryId}/comments`, { query: { page: next } })
    page.value = next
    replyTo.value = null
    await nextTick()
    root.value?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  } catch (cause) { actionError.value = huntErrorMessage(cause, t.value || {}) }
  finally { pageBusy.value = false }
}

async function reload() {
  actionError.value = ''
  await props.refresh()
  if (page.value > 0) await loadPage(page.value)
  else pageData.value = null
}
function onSubmitted(_created: HuntCommentCreatedResponse) { return reload() }
</script>

<template>
  <div id="hunt-comments" ref="root" class="mt-8 border-t border-white/10 pt-8" role="region" :aria-label="t?.comments_title">
    <div v-if="error && !data" class="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-surface-dark py-10 text-center">
      <p class="text-sm text-neutral-400">{{ t?.comments_error }}</p>
      <button type="button" class="rounded-full border border-white/20 px-4 py-2 text-xs text-white hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan" @click="() => refresh()">{{ t?.retry }}</button>
    </div>
    <div v-else-if="pending && !data" class="space-y-3" aria-hidden="true">
      <div class="h-32 animate-pulse rounded-2xl bg-surface-dark" />
      <div class="h-16 animate-pulse rounded-2xl bg-surface-dark" />
    </div>
    <template v-else>
      <div v-if="inviteFounderComment" class="mb-4 rounded-2xl border border-white/10 bg-[#131316] p-5" data-hunt-founder-invite>
        <p class="text-[10px] font-sans font-bold uppercase tracking-[0.14em] text-[#00D4FF]">{{ t?.founder_first_comment_title }}</p>
        <p class="mt-2 text-sm font-extralight leading-relaxed text-neutral-300">{{ t?.founder_first_comment_desc }}</p>
      </div>
      <HuntCommentComposer
        :entry-id="summary.entryId"
        :show-rating="!inviteFounderComment"
        :initial-rating="data?.viewerRating ?? null"
        :placeholder="inviteFounderComment ? t?.founder_first_comment_placeholder : undefined"
        :autofocus="focusFirstComment"
        @submitted="onSubmitted"
      />
      <p v-if="actionError" role="alert" class="mt-3 text-xs text-rose-300">{{ actionError }}</p>

      <button v-if="focusId" type="button" class="mt-6 inline-flex items-center gap-1 text-xs font-medium text-[#00D4FF] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan" @click="closeThread">← {{ t?.back_to_comments }}</button>
      <div v-if="rows.length" class="mt-8 space-y-5 [--avatar:28px] [--center:14px] [--step:28px] md:[--avatar:36px] md:[--center:18px] md:[--step:44px]" :aria-busy="pageBusy">
        <HuntCommentNodeView
          v-for="row in rows" :key="row.comment.id" :comment="row.comment" :guide="guides.get(row.comment.id)" :entry-id="summary.entryId" :reply-open="replyTo === row.comment.id"
          :view-depth="row.viewDepth" :cap="cap" :replying-to="row.replyingTo" :hidden-replies="row.hiddenReplies" :replies-open="row.repliesOpen" :can-continue="row.canContinue"
          @toggle-reply="toggleReply(row)" @toggle-replies="toggleReplies(row.comment.id)" @continue="openThread(row.comment.id)" @changed="reload" @failed="actionError = $event"
        />
      </div>
      <p v-else class="mt-8 text-sm text-neutral-500">{{ t?.no_comments }}</p>

      <nav v-if="pageCount > 1" class="mt-8 flex items-center justify-between gap-3 border-t border-white/10 pt-5" :aria-label="t?.pagination_label">
        <button type="button" :disabled="page === 0 || pageBusy" class="rounded-full border border-white/20 px-4 py-2 text-xs text-white transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan disabled:opacity-40" @click="loadPage(page - 1)">{{ t?.pagination_prev }}</button>
        <span class="text-xs text-neutral-400" aria-live="polite">{{ t?.pagination_status?.replace('{page}', String(page + 1)).replace('{total}', String(pageCount)) }}</span>
        <button type="button" :disabled="page + 1 >= pageCount || pageBusy" class="rounded-full border border-white/20 px-4 py-2 text-xs text-white transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan disabled:opacity-40" @click="loadPage(page + 1)">{{ t?.pagination_next }}</button>
      </nav>
    </template>
  </div>
</template>
