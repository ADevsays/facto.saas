<script setup lang="ts">
import type { HuntCommentNode } from '../types'
import { CornerDownRight, Hammer } from 'lucide-vue-next'
import HuntCommentComposer from './HuntCommentComposer.vue'
import es from '../locales/es.json'
import en from '../locales/en.json'
import { huntErrorMessage } from '../utils/error-message'
import { COMMENT_MAX_DEPTH, COMMENT_INLINE_MAX, commentIndentLevel, type ThreadGuide } from '../utils/comment-thread'

// Un comentario del hilo. El texto del usuario siempre se interpola (escapado): un <script> se ve como texto literal.
const props = defineProps<{
  comment: HuntCommentNode; entryId: string; replyOpen: boolean; guide?: ThreadGuide
  viewDepth?: number; cap?: number; replyingTo?: string; hiddenReplies?: number; repliesOpen?: boolean; canContinue?: boolean
}>()
const emit = defineEmits<{ 'toggle-reply': []; 'toggle-replies': []; continue: []; changed: []; failed: [message: string] }>()
const { t } = useLanguage({ es, en })
const editing = ref(false)
const editBody = ref('')
// Sangría y geometría de las líneas usan --avatar/--step/--center, definidas por el contenedor del hilo (distintas en móvil y escritorio).
const level = computed(() => commentIndentLevel(props.viewDepth ?? props.comment.depth, props.cap))
const GAP = 20 // space-y-5 entre comentarios
const canReply = computed(() => props.comment.depth < COMMENT_MAX_DEPTH && (props.viewDepth ?? props.comment.depth) < COMMENT_INLINE_MAX)
// Mismo fallback que el avatar del fundador en el resto del sitio: círculo con la inicial (hasta dos iniciales del nombre).
const initials = computed(() => (props.comment.authorName || '?').trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join('') || '?')

async function saveEdit() {
  try {
    await $fetch(`/api/hunt/comments/${props.comment.id}`, { method: 'PATCH', body: { body: editBody.value } })
    editing.value = false
    emit('changed')
  } catch (cause) { emit('failed', huntErrorMessage(cause, t.value || {})) }
}
async function remove() {
  try { await $fetch(`/api/hunt/comments/${props.comment.id}`, { method: 'DELETE' }); emit('changed') }
  catch (cause) { emit('failed', huntErrorMessage(cause, t.value || {})) }
}
</script>

<template>
  <article class="relative flex gap-3" :style="{ marginLeft: `calc(${level} * var(--step))` }" :aria-label="comment.authorName || t?.deleted_comment">
    <template v-if="guide">
      <span v-for="(active, column) in guide.pass" v-show="active" :key="`pass-${column}`" class="pointer-events-none absolute w-px bg-white/15" :style="{ left: `calc(${column - level} * var(--step) + var(--center))`, top: `-${GAP}px`, bottom: `-${GAP}px` }" aria-hidden="true" />
      <template v-if="guide.elbow">
        <span class="pointer-events-none absolute rounded-bl-2xl border-b border-l border-white/15" :style="{ left: 'calc(var(--center) - var(--step))', width: 'calc(var(--step) - var(--center) - 2px)', top: `-${GAP}px`, height: `calc(${GAP}px + var(--center))` }" aria-hidden="true" />
        <span v-if="guide.continues" class="pointer-events-none absolute w-px bg-white/15" :style="{ left: 'calc(var(--center) - var(--step))', top: 'var(--center)', bottom: `-${GAP}px` }" aria-hidden="true" />
      </template>
      <span v-if="guide.hasChildren" class="pointer-events-none absolute w-px bg-white/15" :style="{ left: 'var(--center)', top: 'calc(var(--avatar) + 4px)', bottom: `-${GAP}px` }" aria-hidden="true" />
    </template>
    <div class="flex h-[var(--avatar)] w-[var(--avatar)] shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-white/5" aria-hidden="true">
      <img v-if="comment.avatarUrl" :src="comment.avatarUrl" alt="" loading="lazy" class="h-full w-full object-cover" />
      <span v-else class="font-serif text-xs font-bold text-neutral-300">{{ initials }}</span>
    </div>
    <div class="min-w-0 flex-1">
    <p class="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-400">
      <span class="text-sm font-semibold text-white">{{ comment.authorName || (comment.status === 'deleted' ? t?.deleted_comment : '') }}</span>
      <span v-if="comment.isVerifiedFounder" class="inline-flex items-center gap-1 rounded-full border border-[#00D4FF]/30 bg-[#00D4FF]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#00D4FF]"><Hammer :size="11" aria-hidden="true" />{{ t?.creator_badge }}</span>
    </p>
    <p v-if="replyingTo" class="mb-1 flex items-center gap-1 text-[11px] text-neutral-500"><CornerDownRight :size="12" aria-hidden="true" />{{ t?.replying_to?.replace('{name}', replyingTo) }}</p>
    <textarea v-if="editing" v-model="editBody" maxlength="2000" rows="3" class="w-full rounded-xl border border-white/10 bg-surface-dark p-3 text-sm text-white outline-none focus:border-[#00D4FF]/50" :aria-label="t?.edit_comment" />
    <p v-else class="whitespace-pre-wrap break-words font-sans text-sm font-light leading-relaxed tracking-[0.02em] text-neutral-300">{{ comment.body }}</p>
    <div v-if="comment.status !== 'deleted'" class="mt-2 flex flex-wrap gap-4 text-xs">
      <button v-if="canReply" type="button" :aria-expanded="replyOpen" class="text-neutral-300 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan" @click="emit('toggle-reply')">{{ t?.reply }}</button>
      <button v-if="comment.canEdit && !editing" type="button" class="text-neutral-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan" @click="editing = true; editBody = comment.body">{{ t?.edit_comment }}</button>
      <button v-if="comment.canDelete" type="button" class="text-neutral-400 hover:text-rose-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan" @click="remove">{{ t?.delete_comment }}</button>
      <template v-if="editing">
        <button type="button" class="text-white" @click="saveEdit">{{ t?.save_comment }}</button>
        <button type="button" class="text-neutral-500" @click="editing = false">{{ t?.cancel }}</button>
      </template>
    </div>
    <button v-if="hiddenReplies || repliesOpen" type="button" :aria-expanded="repliesOpen" class="mt-2 inline-flex items-center gap-2 text-xs font-medium text-[#00D4FF] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan" @click="emit('toggle-replies')">
      {{ repliesOpen ? t?.hide_replies : (hiddenReplies === 1 ? t?.view_reply_one : t?.view_replies?.replace('{count}', String(hiddenReplies))) }}
    </button>
    <button v-if="canContinue" type="button" class="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#00D4FF] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan" @click="emit('continue')">{{ t?.continue_thread }} →</button>
    <div v-if="replyOpen" class="mt-3">
      <HuntCommentComposer :entry-id="entryId" :parent-id="comment.id" :placeholder="t?.reply_placeholder" autofocus @submitted="emit('toggle-reply'); emit('changed')" @cancel="emit('toggle-reply')" />
    </div>
    </div>
  </article>
</template>
