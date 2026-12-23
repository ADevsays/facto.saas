<script setup lang="ts">
import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-vue-next'
import es from '../locales/es.json'
import en from '../locales/en.json'

interface Screenshot { id: string; avifUrl: string; webpUrl: string; thumbnailUrl: string; width: number; height: number; altText: string }
const props = defineProps<{ media: Screenshot[] }>()
const { t } = useLanguage({ es, en })
const index = ref(0)
const expanded = ref(false)
const touchStart = ref<number | null>(null)
const current = computed(() => props.media[index.value])

// Miniaturas (480px) y capturas grandes. Las grandes solo se piden cuando el usuario las visita,
// y el conjunto de cargadas se guarda para que volver a una captura sea instantáneo.
const frame = ref<HTMLElement | null>(null)
const preloadThumbs = ref(false)
const requested = ref(new Set<string>(props.media[0] ? [props.media[0].id] : []))
const loaded = ref(new Set<string>())
const shots = computed(() => props.media.map((item, position) => ({ item, position })))
const thumbs = computed(() => shots.value.filter(({ position }) => preloadThumbs.value || position === index.value))
const fulls = computed(() => shots.value.filter(({ item }) => requested.value.has(item.id)))
const expandedStyle = computed(() => {
  const shot = current.value
  if (!shot) return {}
  return {
    aspectRatio: `${shot.width} / ${shot.height}`,
    width: `min(100%, ${shot.width}px, calc((100dvh - 2rem) * ${shot.width / shot.height}))`
  }
})

let requestTimer: ReturnType<typeof setTimeout> | undefined
let idleHandle: number | undefined
let idleFallback: ReturnType<typeof setTimeout> | undefined

function move(delta: number) { if (props.media.length) index.value = (index.value + delta + props.media.length) % props.media.length }
function markLoaded(id: string) { loaded.value.add(id) }
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1) }
  if (event.key === 'ArrowRight') { event.preventDefault(); move(1) }
  if (event.key === 'Escape') expanded.value = false
}
function onTouchEnd(event: TouchEvent) {
  if (touchStart.value === null) return
  const delta = event.changedTouches[0].clientX - touchStart.value
  if (Math.abs(delta) > 40) move(delta < 0 ? 1 : -1)
  touchStart.value = null
}

// Pedir la grande solo tras 150 ms en reposo: pasar deprisa no descarga todas.
watch(() => current.value?.id, id => {
  clearTimeout(requestTimer)
  if (!id || requested.value.has(id)) return
  requestTimer = setTimeout(() => requested.value.add(id), 150)
})
watch(expanded, value => { if (import.meta.client) document.body.style.overflow = value ? 'hidden' : '' })

onMounted(() => {
  // Con ahorro de datos activo no se precargan miniaturas; Safari no tiene requestIdleCallback.
  if (!(navigator as any).connection?.saveData) {
    const start = () => { preloadThumbs.value = true }
    if ('requestIdleCallback' in window) idleHandle = window.requestIdleCallback(start, { timeout: 2000 })
    else idleFallback = setTimeout(start, 300)
  }
  // Con SSR la imagen puede cargar antes de hidratar y @load no se dispararía: la marcamos aquí.
  frame.value?.querySelectorAll<HTMLImageElement>('img[data-full-id]').forEach(img => {
    const id = img.dataset.fullId
    if (id && img.complete && img.naturalWidth > 0) markLoaded(id)
  })
})
onBeforeUnmount(() => {
  if (import.meta.client) document.body.style.overflow = ''
  clearTimeout(requestTimer)
  clearTimeout(idleFallback)
  if (idleHandle !== undefined && 'cancelIdleCallback' in window) window.cancelIdleCallback(idleHandle)
})
</script>

<template>
  <div v-if="current" class="min-w-0">
    <div ref="frame" class="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan" role="region" aria-roledescription="carousel" :aria-label="t?.screenshots_carousel_label" tabindex="0" @keydown="onKeydown" @touchstart.passive="touchStart = $event.touches[0].clientX" @touchend="onTouchEnd">
      <!-- Capa de miniaturas: ya hay una imagen descargada que se ve mientras llega la grande, así no queda la captura anterior con el indicador nuevo. -->
      <img v-for="{ item, position } in thumbs" :key="`thumb-${item.id}`" :src="item.thumbnailUrl" alt="" aria-hidden="true" decoding="sync" fetchpriority="low" draggable="false" class="absolute inset-0 size-full object-contain" :class="position === index ? 'opacity-100' : 'opacity-0'">
      <!-- Capa grande encima: se monta al pedirla y queda en el DOM para que volver sea instantáneo. -->
      <picture v-for="{ item, position } in fulls" :key="`full-${item.id}`"><source type="image/avif" :srcset="item.avifUrl"><img loading="lazy" decoding="async" :data-full-id="item.id" :alt="item.altText" :aria-hidden="position === index ? undefined : 'true'" class="absolute inset-0 size-full object-contain" :class="position === index && loaded.has(item.id) ? 'opacity-100' : 'opacity-0'" @load="markLoaded(item.id)" :src="item.webpUrl"></picture>
      <button v-if="media.length > 1" type="button" class="absolute left-2 md:left-3 top-1/2 grid size-8 md:size-10 -translate-y-1/2 place-items-center rounded-full bg-black/65 text-white backdrop-blur" :aria-label="t?.screenshot_prev" @click="move(-1)"><ChevronLeft :size="18" /></button>
      <button v-if="media.length > 1" type="button" class="absolute right-2 md:right-3 top-1/2 grid size-8 md:size-10 -translate-y-1/2 place-items-center rounded-full bg-black/65 text-white backdrop-blur" :aria-label="t?.screenshot_next" @click="move(1)"><ChevronRight :size="18" /></button>
      <button type="button" class="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-black/65 text-white backdrop-blur" :aria-label="t?.screenshot_open" @click="expanded = true"><Maximize2 :size="16" /></button>
      <div v-if="media.length > 1" class="absolute inset-x-0 bottom-3 flex justify-center gap-2">
        <button v-for="(item, position) in media" :key="item.id" type="button" class="size-2.5 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-200" :class="index === position ? 'bg-white' : 'bg-white/40'" :aria-label="t?.screenshot_goto?.replace('{position}', String(position + 1))" :aria-pressed="index === position" @click="index = position" />
      </div>
    </div>
    <p class="mt-2 text-right text-xs text-neutral-500" aria-live="polite">{{ index + 1 }} / {{ media.length }}</p>
    <Teleport to="body">
    <div v-if="expanded" class="fixed inset-0 z-[200] flex items-center justify-center bg-black/95 p-4" role="dialog" aria-modal="true" :aria-label="t?.screenshot_open" @click.self="expanded = false" @keydown="onKeydown">
      <!-- La miniatura queda siempre debajo y la grande se superpone al cargar; el contenedor conserva el tamaño. Va antes del botón de cerrar para que este quede encima. -->
      <div :key="current.id" class="relative" :style="expandedStyle">
        <img :src="current.thumbnailUrl" alt="" aria-hidden="true" decoding="sync" class="absolute inset-0 size-full object-contain">
        <picture v-if="requested.has(current.id)"><source type="image/avif" :srcset="current.avifUrl"><img decoding="async" :alt="current.altText" class="absolute inset-0 size-full object-contain" @load="markLoaded(current.id)" :src="current.webpUrl"></picture>
      </div>
      <button type="button" class="absolute right-5 top-5 grid size-11 place-items-center rounded-full border border-white/20 text-white" :aria-label="t?.screenshot_close" @click="expanded = false"><X :size="18" /></button>
    </div>
    </Teleport>
  </div>
</template>

<style scoped>
@media (prefers-reduced-motion: reduce) { * { scroll-behavior: auto !important; transition-duration: 0.01ms !important; } }
</style>
