<script setup lang="ts">
import { AlertCircle, ArrowLeft, ArrowRight, Check, ChevronDown, ImagePlus, Loader2, Trash2 } from 'lucide-vue-next'
import es from '../locales/es.json'
import en from '../locales/en.json'
import { huntErrorMessage } from '../utils/error-message'

type EntryStatus = 'draft' | 'pending_review' | 'published' | 'hidden'
interface HuntEntry { id: string; saas_id: string; status: EntryStatus; tagline: string | null; long_description?: string | null; launch_date: string | null; launched_at: string | null }
interface HuntMedia { id: string; sort_order: number; alt_text: string; width: number; height: number; avifUrl: string; webpUrl: string; thumbnailUrl: string }
// Cada miniatura es una captura ya guardada o una imagen elegida que aún no se ha subido.
interface Tile { key: string; media: HuntMedia | null; file: File | null; previewUrl: string; state: 'idle' | 'uploading' | 'error'; error: string }
type SaveState = 'idle' | 'saving' | 'saved' | 'error'

const props = defineProps<{ saasId: string; slug?: string | null }>()
const localePath = useLocalePath()
const { t } = useLanguage({ es, en })
const { $posthog } = useNuxtApp()

const MAX_MEDIA = 8
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif']

const entry = ref<HuntEntry | null>(null)
const tiles = ref<Tile[]>([])
const removedIds = ref<string[]>([])
const startupStatus = ref('pending_review')
const tagline = ref('')
const longDescription = ref('')
const savedTagline = ref('')
const savedDescription = ref('')
const savedOrder = ref<string[]>([])
const saveState = ref<SaveState>('idle')
const loading = ref(true)
const publishing = ref(false)
const errorMessage = ref('')
const dragging = ref(false)
const dragIndex = ref<number | null>(null)
const dragOverIndex = ref<number | null>(null)

let entryPromise: Promise<HuntEntry> | null = null
let saving: Promise<boolean> | null = null

const status = computed<EntryStatus | null>(() => entry.value?.status ?? null)
const isPublished = computed(() => status.value === 'published')
const statusLabel = computed(() => (status.value ? t.value?.[`status_${status.value}`] : ''))
const taglineLength = computed(() => tagline.value.trim().length)
const tagChanged = computed(() => !isPublished.value && tagline.value.trim() !== savedTagline.value.trim())
const descChanged = computed(() => longDescription.value.trim() !== savedDescription.value.trim())
const newTiles = computed(() => tiles.value.filter(tile => !tile.media))
const currentSavedOrder = computed(() => tiles.value.filter(tile => tile.media).map(tile => tile.media!.id))
const orderChanged = computed(() => newTiles.value.length > 0 || currentSavedOrder.value.join() !== savedOrder.value.filter(id => !removedIds.value.includes(id)).join())
const mediaChanged = computed(() => removedIds.value.length > 0 || orderChanged.value)
const hasPendingChanges = computed(() => tagChanged.value || descChanged.value || mediaChanged.value)
const remainingSlots = computed(() => MAX_MEDIA - tiles.value.length)

// Lo que falta para poder publicar: una lista corta en lugar de un botón deshabilitado sin explicación.
const missing = computed(() => {
  const list: string[] = []
  if (startupStatus.value !== 'published') list.push(t.value?.ready_startup || '')
  if (taglineLength.value < 10) list.push(t.value?.ready_tagline || '')
  if (tiles.value.length < 1) list.push(t.value?.ready_media || '')
  return list
})
const canPublish = computed(() => !missing.value.length && !publishing.value && saveState.value !== 'saving')

// Al volver a editar, el indicador deja de decir "Guardado".
watch(hasPendingChanges, (pending) => { if (pending && saveState.value !== 'saving') saveState.value = 'idle' })

function fail(cause: unknown) {
  errorMessage.value = huntErrorMessage(cause, t.value || {})
  saveState.value = 'error'
}

function savedTile(media: HuntMedia): Tile {
  return { key: media.id, media, file: null, previewUrl: media.thumbnailUrl, state: 'idle', error: '' }
}

async function load() {
  loading.value = true
  errorMessage.value = ''
  try {
    const data = await $fetch<{ entry: HuntEntry | null; media: HuntMedia[]; startupStatus: string }>('/api/hunt/entries', { query: { saasId: props.saasId } })
    entry.value = data.entry
    startupStatus.value = data.startupStatus
    tiles.value = data.media.map(savedTile)
    savedOrder.value = data.media.map(item => item.id)
    removedIds.value = []
    tagline.value = savedTagline.value = data.entry?.tagline || ''
    longDescription.value = savedDescription.value = data.entry?.long_description || ''
  } catch (cause) { errorMessage.value = huntErrorMessage(cause, t.value || {}) }
  finally { loading.value = false }
}

// La entrada se crea sola al guardar por primera vez: no hay paso de "activar".
function ensureEntry(): Promise<HuntEntry> {
  if (entry.value) return Promise.resolve(entry.value)
  entryPromise ??= $fetch<HuntEntry>('/api/hunt/entries', { method: 'POST', body: { saasId: props.saasId } })
    .then((created) => { entry.value = created; return created })
    .finally(() => { entryPromise = null })
  return entryPromise
}

async function patchEntry(id: string, body: Record<string, string>) {
  return $fetch<{ tagline: string | null; long_description: string | null; status: EntryStatus }>(`/api/hunt/entries/${id}`, { method: 'PATCH', body })
}

// La frase y la descripción van en peticiones separadas: si falta la actualización de base de datos de la
// descripción, la frase igualmente se guarda.
async function persistText() {
  if (!tagChanged.value && !descChanged.value) return
  const current = await ensureEntry()
  if (tagChanged.value) {
    const sent = tagline.value
    const result = await patchEntry(current.id, { tagline: sent })
    savedTagline.value = sent
    current.tagline = result.tagline
  }
  if (descChanged.value) {
    const sent = longDescription.value
    const result = await patchEntry(current.id, { longDescription: sent })
    savedDescription.value = sent
    current.long_description = result.long_description
  }
}

async function uploadTile(tile: Tile, entryId: string) {
  tile.state = 'uploading'
  tile.error = ''
  try {
    const upload = await $fetch<{ uploadId: string }>('/api/hunt/media/presign', { method: 'POST', body: { entryId, filename: tile.file!.name, mime: tile.file!.type, bytes: tile.file!.size } })
    const form = new FormData()
    form.append('entryId', entryId)
    form.append('uploadId', upload.uploadId)
    form.append('file', tile.file!)
    const saved = await $fetch<HuntMedia>('/api/hunt/media/complete', { method: 'POST', body: form })
    const index = tiles.value.findIndex(other => other.key === tile.key)
    if (index >= 0) tiles.value.splice(index, 1, savedTile(saved))
    URL.revokeObjectURL(tile.previewUrl)
    return true
  } catch (cause) {
    tile.state = 'error'
    tile.error = huntErrorMessage(cause, t.value || {})
    return false
  }
}

// Borra las quitadas, sube las nuevas (en orden) y fija el orden final: todo en un solo guardado.
async function persistMedia() {
  if (!mediaChanged.value) return
  const current = await ensureEntry()
  for (const id of [...removedIds.value]) {
    try { await $fetch(`/api/hunt/media/${id}`, { method: 'DELETE' }) }
    catch (cause) { if ((cause as any)?.statusCode !== 404) throw cause }
    removedIds.value = removedIds.value.filter(other => other !== id)
  }
  let failed = 0
  for (const tile of tiles.value.filter(item => !item.media)) {
    if (!(await uploadTile(tile, current.id))) failed++
  }
  const finalIds = currentSavedOrder.value
  const serverOrder = savedOrder.value.filter(id => finalIds.includes(id))
  const uploadedIds = finalIds.filter(id => !serverOrder.includes(id))
  if (finalIds.length && finalIds.join() !== [...serverOrder, ...uploadedIds].join()) {
    await $fetch('/api/hunt/media/reorder', { method: 'PATCH', body: { entryId: current.id, mediaIds: finalIds } })
  }
  savedOrder.value = finalIds
  if (failed) throw Object.assign(new Error('partial_upload'), { partialUpload: true })
}

// Único punto de guardado: lo usan "Guardar cambios" (arriba y en la tarjeta) y "Publicar".
function save(): Promise<boolean> {
  if (saving) return saving.then(ok => (ok ? save() : false))
  saving = (async () => {
    await Promise.resolve() // el finally de abajo no debe correr antes de la asignación
    if (!hasPendingChanges.value) return true
    errorMessage.value = ''
    saveState.value = 'saving'
    try {
      await persistText()
      await persistMedia()
      saveState.value = 'saved'
      return true
    } catch (cause) {
      if ((cause as any)?.partialUpload) { errorMessage.value = t.value?.partial_upload_error || ''; saveState.value = 'error' }
      else fail(cause)
      return false
    }
  })().finally(() => { saving = null })
  return saving
}

function addFiles(files: FileList | File[] | null | undefined) {
  const list = Array.from(files || [])
  errorMessage.value = ''
  const accepted = list.filter(file => ACCEPTED_TYPES.includes(file.type))
  if (accepted.length < list.length) errorMessage.value = t.value?.upload_error || ''
  if (accepted.length > remainingSlots.value) errorMessage.value = t.value?.error_media_limit || ''
  for (const file of accepted.slice(0, Math.max(remainingSlots.value, 0))) {
    tiles.value.push({ key: crypto.randomUUID(), media: null, file, previewUrl: URL.createObjectURL(file), state: 'idle', error: '' })
  }
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  addFiles(input.files)
  input.value = ''
}

function onDrop(event: DragEvent) {
  dragging.value = false
  if (dragIndex.value !== null) return
  addFiles(event.dataTransfer?.files)
}

function moveItem<T>(list: T[], from: number, to: number) {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item!)
  return next
}

function moveTile(index: number, direction: -1 | 1) {
  const target = index + direction
  if (target < 0 || target >= tiles.value.length || saveState.value === 'saving') return
  tiles.value = moveItem(tiles.value, index, target)
}

function removeTile(tile: Tile) {
  if (saveState.value === 'saving') return
  if (tile.media) removedIds.value = [...removedIds.value, tile.media.id]
  else URL.revokeObjectURL(tile.previewUrl)
  tiles.value = tiles.value.filter(other => other.key !== tile.key)
}

function startDrag(index: number, event: DragEvent) {
  if (saveState.value === 'saving') { event.preventDefault(); return }
  dragIndex.value = index
  if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', String(index)) }
}

function endDrag() { dragIndex.value = null; dragOverIndex.value = null }

function dropOn(index: number) {
  const from = dragIndex.value
  endDrag()
  if (from === null || from === index) return
  tiles.value = moveItem(tiles.value, from, index)
}

async function publish() {
  if (publishing.value) return
  publishing.value = true
  errorMessage.value = ''
  try {
    if (!(await save())) return
    const current = await ensureEntry()
    entry.value = await $fetch<HuntEntry>(`/api/hunt/entries/${current.id}/publish`, { method: 'POST' })
    $posthog?.capture('hunt_entry_published', { entry_id: entry.value.id })
  } catch (cause) { errorMessage.value = huntErrorMessage(cause, t.value || {}) }
  finally { publishing.value = false }
}

async function hide() {
  if (!entry.value || publishing.value) return
  publishing.value = true
  try { entry.value = await $fetch<HuntEntry>(`/api/hunt/entries/${entry.value.id}`, { method: 'PATCH', body: { action: 'hide' } }) }
  catch (cause) { errorMessage.value = huntErrorMessage(cause, t.value || {}) }
  finally { publishing.value = false }
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (!hasPendingChanges.value) return
  event.preventDefault()
  event.returnValue = ''
}

defineExpose({ save, hasPendingChanges })

onMounted(() => { load(); window.addEventListener('beforeunload', warnBeforeUnload) })
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnBeforeUnload)
  tiles.value.forEach(tile => { if (!tile.media) URL.revokeObjectURL(tile.previewUrl) })
})
</script>

<template>
  <section class="rounded-3xl border border-white/10 bg-surface-elevated p-6 md:p-8 space-y-6 transition-colors duration-300 hover:border-white/15" aria-labelledby="hunt-settings-title">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="space-y-2 max-w-2xl">
        <h2 id="hunt-settings-title" class="font-serif text-lg md:text-2xl text-white font-normal">{{ t?.settings_title }}</h2>
        <p class="font-sans text-sm text-neutral-400 font-extralight tracking-[0.04em] leading-relaxed">{{ t?.settings_description }}</p>
      </div>
      <div class="flex shrink-0 items-center gap-3">
        <span class="text-[11px] text-neutral-400" role="status" aria-live="polite">
          <span v-if="saveState === 'saving'" class="inline-flex items-center gap-1.5"><Loader2 :size="12" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{{ t?.autosave_saving }}</span>
          <span v-else-if="saveState === 'error'" class="inline-flex items-center gap-1.5 text-rose-200"><AlertCircle :size="12" aria-hidden="true" />{{ t?.autosave_error }}</span>
          <span v-else-if="hasPendingChanges" class="text-amber-200">{{ t?.unsaved_changes }}</span>
          <span v-else-if="saveState === 'saved'" class="inline-flex items-center gap-1.5 text-emerald-300"><Check :size="12" aria-hidden="true" />{{ t?.autosave_saved }}</span>
        </span>
        <span v-if="entry" class="rounded-full border border-white/10 px-3 py-1 text-[10px] font-mono tracking-wider text-neutral-300">{{ statusLabel }}</span>
      </div>
    </div>

    <p v-if="errorMessage" role="alert" class="rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 text-sm text-rose-200">{{ errorMessage }}</p>
    <div v-if="loading" class="h-56 animate-pulse motion-reduce:animate-none rounded-2xl bg-white/5" />

    <template v-else>
      <details class="group rounded-2xl border border-white/10 bg-surface-dark">
        <summary class="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-xs text-neutral-300 transition-colors hover:text-white [&::-webkit-details-marker]:hidden">
          <span>{{ t?.why_toggle }}</span>
          <ChevronDown :size="14" class="shrink-0 text-neutral-400 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
        </summary>
        <p class="px-4 pb-4 text-sm font-sans font-extralight leading-relaxed tracking-[0.03em] text-neutral-300">{{ t?.why_body }}</p>
      </details>

      <div class="space-y-2">
        <label for="hunt-tagline" class="block text-xs font-medium text-neutral-300">{{ t?.tagline_label }}</label>
        <textarea
          id="hunt-tagline"
          v-model="tagline"
          maxlength="140"
          rows="2"
          :readonly="isPublished"
          :placeholder="t?.tagline_placeholder"
          class="block w-full resize-none rounded-xl border border-white/10 bg-surface-dark px-4 py-3 text-sm text-white outline-none focus:border-[#00D4FF]/50 read-only:text-neutral-400"
        />
        <p class="text-right text-[11px] tabular-nums text-neutral-400">{{ tagline.length }}/140</p>
      </div>

      <div class="space-y-3">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h3 class="text-xs font-medium text-neutral-300">{{ t?.screenshots_title }}</h3>
          <span class="text-[10px] font-mono tracking-wider text-neutral-400">{{ t?.media_count?.replace('{count}', String(tiles.length)) }}</span>
        </div>

        <ul v-if="tiles.length" class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <li
            v-for="(tile, index) in tiles"
            :key="tile.key"
            :draggable="saveState !== 'saving'"
            class="group relative overflow-hidden rounded-2xl border bg-surface-dark transition-colors"
            :class="[dragOverIndex === index && dragIndex !== null ? 'border-[#00D4FF]/50' : 'border-white/10', dragIndex === index ? 'opacity-50' : '']"
            @dragstart="startDrag(index, $event)"
            @dragover.prevent="dragOverIndex = index"
            @drop.prevent.stop="dropOn(index)"
            @dragend="endDrag"
          >
            <img :src="tile.previewUrl" :alt="tile.media?.alt_text || ''" draggable="false" class="aspect-video w-full bg-black object-cover" :class="tile.state === 'error' ? 'opacity-40' : ''" />
            <span class="absolute left-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-black/70 text-[10px] font-mono text-white">{{ index + 1 }}</span>
            <span v-if="!tile.media && tile.state === 'idle'" class="absolute right-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] text-amber-200">{{ t?.pending_upload_tag }}</span>

            <div v-if="tile.state === 'uploading'" class="absolute inset-0 grid place-items-center text-[11px] text-white" role="status">
              <span class="inline-flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1"><Loader2 :size="12" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{{ t?.uploading }}</span>
            </div>
            <p v-else-if="tile.state === 'error'" class="absolute inset-x-0 top-8 flex items-center justify-center gap-1 px-2 text-center text-[11px] text-rose-200" role="alert"><AlertCircle :size="12" aria-hidden="true" />{{ tile.error || t?.upload_error }}</p>

            <div class="absolute inset-x-0 bottom-0 flex justify-end gap-2 bg-black/60 p-1.5 opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100">
              <button type="button" :aria-disabled="index === 0" class="grid size-9 place-items-center rounded-lg border border-white/15 text-white aria-disabled:opacity-30" :aria-label="t?.move_left" @click="moveTile(index, -1)"><ArrowLeft :size="13" /></button>
              <button type="button" :aria-disabled="index === tiles.length - 1" class="grid size-9 place-items-center rounded-lg border border-white/15 text-white aria-disabled:opacity-30" :aria-label="t?.move_right" @click="moveTile(index, 1)"><ArrowRight :size="13" /></button>
              <button type="button" class="grid size-9 place-items-center rounded-lg border border-rose-300/20 text-rose-200" :aria-label="t?.remove_media" @click="removeTile(tile)"><Trash2 :size="13" /></button>
            </div>
          </li>
        </ul>

        <label
          class="flex cursor-pointer items-center justify-center gap-3 rounded-2xl border border-dashed bg-surface-dark px-6 text-center transition-colors duration-300 focus-within:border-[#00D4FF]/50"
          :class="[dragging ? 'border-[#00D4FF]/50' : 'border-white/15 hover:border-white/30', tiles.length ? 'py-4' : 'py-10', remainingSlots <= 0 ? 'pointer-events-none opacity-50' : '']"
          @dragover.prevent="dragging = dragIndex === null"
          @dragleave="dragging = false"
          @drop.prevent="onDrop"
        >
          <ImagePlus :size="18" class="shrink-0 text-neutral-400" aria-hidden="true" />
          <span class="text-xs text-neutral-300">{{ t?.screenshots_dropzone }}<span class="block text-[10px] text-neutral-500">{{ t?.screenshots_formats }}</span></span>
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" class="sr-only" :disabled="remainingSlots <= 0" @change="onFileChange" />
        </label>
      </div>

      <div class="space-y-2">
        <label for="hunt-long-description" class="block text-xs font-medium text-neutral-300">{{ t?.long_description_label }}</label>
        <textarea
          id="hunt-long-description"
          v-model="longDescription"
          maxlength="2000"
          rows="6"
          :placeholder="t?.long_description_placeholder"
          class="block w-full resize-y rounded-xl border border-white/10 bg-surface-dark px-4 py-3 text-sm text-white outline-none focus:border-[#00D4FF]/50"
        />
        <p class="text-[11px] text-neutral-400">{{ t?.long_description_hint }} <span class="tabular-nums">{{ longDescription.length }}/2000</span></p>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-5">
        <ul v-if="!isPublished && status !== 'pending_review' && missing.length" class="space-y-1 text-[11px] text-neutral-400" :aria-label="t?.ready_title">
          <li class="text-neutral-300">{{ t?.ready_title }}</li>
          <li v-for="item in missing" :key="item" class="flex items-center gap-1.5"><span class="size-1 rounded-full bg-neutral-500" aria-hidden="true" />{{ item }}</li>
        </ul>
        <span v-else />

        <div class="ml-auto flex flex-wrap items-center justify-end gap-2 text-xs">
          <button type="button" :disabled="!hasPendingChanges || saveState === 'saving'" class="inline-flex items-center gap-2 rounded-full border border-white/20 px-6 py-3 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-white/5 disabled:opacity-40 disabled:hover:bg-transparent" @click="save">
            <Loader2 v-if="saveState === 'saving'" :size="13" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            {{ t?.save_changes }}
          </button>
          <NuxtLink v-if="isPublished && slug" :to="localePath(`/saas/${slug}?primer_comentario=1#hunt-comments`)" class="group inline-flex items-center gap-1.5 px-2 py-3 text-xs font-bold uppercase tracking-widest text-[#00D4FF] transition-colors hover:text-white" data-hunt-first-comment>
            {{ t?.first_comment_cta }}
            <span aria-hidden="true" class="transition-transform group-hover:translate-x-0.5">→</span>
          </NuxtLink>
          <button v-if="isPublished" type="button" :disabled="publishing" class="rounded-full border border-amber-300/20 px-6 py-3 text-xs font-bold uppercase tracking-widest text-amber-100 disabled:opacity-50" @click="hide">{{ t?.hide_hunt }}</button>
          <button v-else-if="status === 'pending_review'" type="button" disabled class="rounded-full border border-amber-300/20 px-6 py-3 text-xs font-bold uppercase tracking-widest text-amber-100">{{ t?.status_pending_review }}</button>
          <button v-else type="button" :disabled="!canPublish" class="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-xs font-bold uppercase tracking-widest text-black transition-transform duration-300 hover:scale-[1.01] disabled:opacity-40 disabled:hover:scale-100 motion-reduce:transition-none" @click="publish">
            <Loader2 v-if="publishing" :size="13" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            {{ publishing ? t?.publishing : (status === 'hidden' ? t?.restore_hunt : t?.publish_hunt) }}
          </button>
        </div>
      </div>
    </template>
  </section>
</template>
