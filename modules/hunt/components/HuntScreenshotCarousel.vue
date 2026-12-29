<script setup lang="ts">
import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-vue-next'
import es from '../locales/es.json'
import en from '../locales/en.json'

interface Screenshot { id: string; avifUrl: string; webpUrl: string; width: number; height: number; altText: string }
const props = defineProps<{ media: Screenshot[] }>()
const { t } = useLanguage({ es, en })

// index: captura pedida. shownId: captura pintada (solo pasa a la pedida cuando está lista).
const index = ref(0)
const shownId = ref<string | null>(props.media[0]?.id ?? null)
const ready = ref(new Set<string>())
const visited = ref(new Set<string>(props.media[0] ? [props.media[0].id] : []))
const mounted = ref(false)
const saveData = ref(false)
const expanded = ref(false)
const frame = ref<HTMLElement | null>(null)
const dialog = ref<HTMLElement | null>(null)
const closeBtn = ref<HTMLButtonElement | null>(null)
const expandBtn = ref<HTMLButtonElement | null>(null)
const current = computed(() => props.media[index.value])
const shots = computed(() => props.media.map((item, position) => ({ item, position })))

// Antes de hidratar solo la primera (SSR). Después, todas; con ahorro de datos, la activa, sus vecinas y las visitadas.
const mountedShots = computed(() => {
  const total = props.media.length
  if (!total) return []
  if (!mounted.value) return shots.value.slice(0, 1)
  if (!saveData.value) return shots.value
  const near = new Set([0, index.value, (index.value + 1) % total, (index.value - 1 + total) % total])
  return shots.value.filter(({ item, position }) => near.has(position) || visited.value.has(item.id))
})

let previousOverflow = ''
let swipeStart: { x: number; y: number } | null = null

function markReady(id: string) {
  if (ready.value.has(id)) return
  ready.value = new Set(ready.value).add(id)
}
function onLoad(id: string, event: Event) {
  const img = event.target as HTMLImageElement
  const done = () => markReady(id)
  // decode() evita el parpadeo al pintar; si falla, la imagen se marca igualmente
  if (typeof img.decode === 'function') img.decode().then(done).catch(done)
  else done()
}
function go(position: number) {
  const total = props.media.length
  if (!total) return
  index.value = ((position % total) + total) % total
}
function move(delta: number) { go(index.value + delta) }
// Marca como listas las imágenes que ya estaban cargadas (antes de hidratar o al reabrir la ampliada).
function scanComplete() {
  for (const root of [frame.value, dialog.value]) {
    root?.querySelectorAll<HTMLImageElement>('img[data-full-id]').forEach(img => {
      if (img.complete && img.dataset.fullId) markReady(img.dataset.fullId)
    })
  }
}
function syncShown() {
  const id = current.value?.id
  if (id && ready.value.has(id)) shownId.value = id
}
function trapFocus(event: KeyboardEvent) {
  const root = dialog.value
  const buttons = root ? Array.from(root.querySelectorAll<HTMLButtonElement>('button')) : []
  if (!buttons.length) return
  const first = buttons[0]
  const last = buttons[buttons.length - 1]
  const active = document.activeElement
  const inside = !!active && !!root?.contains(active)
  if (event.shiftKey && (active === first || !inside)) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && (active === last || !inside)) { event.preventDefault(); first.focus() }
}
function onFrameKeydown(event: KeyboardEvent) {
  // Con la ampliada abierta el teclado lo gestiona el listener de window
  if (expanded.value) return
  if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1) }
  else if (event.key === 'ArrowRight') { event.preventDefault(); move(1) }
}
function onWindowKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1) }
  else if (event.key === 'ArrowRight') { event.preventDefault(); move(1) }
  else if (event.key === 'Escape') { event.preventDefault(); expanded.value = false }
  else if (event.key === 'Tab') trapFocus(event)
}
function onTouchStart(event: TouchEvent) {
  // Con varios dedos (pellizco para ampliar) no se interpreta deslizamiento
  swipeStart = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null
}
function onTouchEnd(event: TouchEvent) {
  const start = swipeStart
  swipeStart = null
  if (!start || event.touches.length > 0 || event.changedTouches.length !== 1) return
  const dx = event.changedTouches[0].clientX - start.x
  const dy = event.changedTouches[0].clientY - start.y
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1)
}

// Si cambia el conjunto de capturas, se reinicia de forma segura.
watch(() => props.media.map(m => m.id).join('|'), () => {
  index.value = 0
  shownId.value = props.media[0]?.id ?? null
  ready.value = new Set()
  visited.value = new Set(shownId.value ? [shownId.value] : [])
  nextTick(scanComplete)
})
watch(() => current.value?.id, id => { if (id) visited.value = new Set(visited.value).add(id) })
watch([index, ready], syncShown)

watch(expanded, open => {
  if (!import.meta.client) return
  if (open) {
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onWindowKeydown)
    nextTick(() => {
      scanComplete()
      const el = closeBtn.value ?? dialog.value
      el?.focus()
    })
  } else {
    document.body.style.overflow = previousOverflow
    window.removeEventListener('keydown', onWindowKeydown)
    expandBtn.value?.focus()
  }
})

onMounted(() => {
  saveData.value = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true
  mounted.value = true
  nextTick(scanComplete)
})
onBeforeUnmount(() => {
  if (!import.meta.client) return
  window.removeEventListener('keydown', onWindowKeydown)
  if (expanded.value) document.body.style.overflow = previousOverflow
})
</script>

<template>
  <div v-if="current" class="min-w-0">
    <div ref="frame" class="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan" role="region" aria-roledescription="carousel" :aria-label="t?.screenshots_carousel_label" tabindex="0" @keydown="onFrameKeydown" @touchstart.passive="onTouchStart" @touchend="onTouchEnd">
      <!-- Capturas grandes apiladas: se pinta la de shownId; las demás quedan montadas y en cache. -->
      <picture v-for="{ item, position } in mountedShots" :key="`full-${item.id}`">
        <source type="image/avif" :srcset="item.avifUrl">
        <img :src="item.webpUrl" :data-full-id="item.id" :alt="item.altText" :aria-hidden="item.id === shownId ? undefined : 'true'" loading="eager" decoding="sync" :fetchpriority="position === index ? 'auto' : 'low'" draggable="false" class="absolute inset-0 size-full object-contain" :class="item.id === shownId ? 'opacity-100' : 'opacity-0'" @load="onLoad(item.id, $event)" @error="markReady(item.id)">
      </picture>
      <button v-if="media.length > 1" type="button" class="absolute left-2 md:left-3 top-1/2 grid size-8 md:size-10 -translate-y-1/2 place-items-center rounded-full bg-black/65 text-white backdrop-blur" :aria-label="t?.screenshot_prev" @click="move(-1)"><ChevronLeft :size="18" /></button>
      <button v-if="media.length > 1" type="button" class="absolute right-2 md:right-3 top-1/2 grid size-8 md:size-10 -translate-y-1/2 place-items-center rounded-full bg-black/65 text-white backdrop-blur" :aria-label="t?.screenshot_next" @click="move(1)"><ChevronRight :size="18" /></button>
      <button ref="expandBtn" type="button" class="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-black/65 text-white backdrop-blur" :aria-label="t?.screenshot_open" @click="expanded = true"><Maximize2 :size="16" /></button>
      <div v-if="media.length > 1" class="absolute inset-x-0 bottom-3 flex justify-center gap-2">
        <button v-for="(item, position) in media" :key="item.id" type="button" class="size-2.5 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-200" :class="index === position ? 'bg-white' : 'bg-white/40'" :aria-label="t?.screenshot_goto?.replace('{position}', String(position + 1))" :aria-pressed="index === position" @click="go(position)" />
      </div>
    </div>
    <p class="mt-2 text-right text-xs text-neutral-500" aria-live="polite">{{ index + 1 }} / {{ media.length }}</p>
    <Teleport to="body">
    <div v-if="expanded" ref="dialog" class="fixed inset-0 z-[200] bg-black/95" role="dialog" aria-modal="true" :aria-label="t?.screenshot_open" tabindex="-1" @click.self="expanded = false" @touchstart.passive="onTouchStart" @touchend="onTouchEnd">
      <!-- Todas montadas y apiladas con las mismas URLs (ya en cache); solo se ve la de shownId. -->
      <div class="absolute inset-x-2 inset-y-20 md:inset-x-24 md:inset-y-16" @click.self="expanded = false">
        <picture v-for="{ item, position } in mountedShots" :key="`dialog-${item.id}`">
          <source type="image/avif" :srcset="item.avifUrl">
          <img :src="item.webpUrl" :data-full-id="item.id" :width="item.width" :height="item.height" :alt="item.altText" :aria-hidden="item.id === shownId ? undefined : 'true'" loading="eager" decoding="sync" :fetchpriority="position === index ? 'auto' : 'low'" class="absolute inset-0 m-auto h-auto w-auto max-h-full max-w-full" :class="item.id === shownId ? 'opacity-100' : 'opacity-0 pointer-events-none'" @load="onLoad(item.id, $event)" @error="markReady(item.id)">
        </picture>
      </div>
      <button v-if="media.length > 1" type="button" class="absolute bottom-4 left-5 z-10 grid size-11 md:size-12 md:bottom-auto md:top-1/2 md:-translate-y-1/2 place-items-center rounded-full bg-black/65 text-white backdrop-blur" :aria-label="t?.screenshot_prev" @click="move(-1)"><ChevronLeft :size="22" /></button>
      <button v-if="media.length > 1" type="button" class="absolute bottom-4 right-5 z-10 grid size-11 md:size-12 md:bottom-auto md:top-1/2 md:-translate-y-1/2 place-items-center rounded-full bg-black/65 text-white backdrop-blur" :aria-label="t?.screenshot_next" @click="move(1)"><ChevronRight :size="22" /></button>
      <button ref="closeBtn" type="button" class="absolute right-5 top-5 z-10 grid size-11 place-items-center rounded-full border border-white/20 text-white" :aria-label="t?.screenshot_close" @click="expanded = false"><X :size="18" /></button>
      <p v-if="media.length > 1" class="pointer-events-none absolute inset-x-0 bottom-7 z-10 text-center text-sm text-white/80" aria-live="polite">{{ index + 1 }} / {{ media.length }}</p>
    </div>
    </Teleport>
  </div>
</template>

<style scoped>
@media (prefers-reduced-motion: reduce) { * { scroll-behavior: auto !important; transition-duration: 0.01ms !important; } }
</style>
