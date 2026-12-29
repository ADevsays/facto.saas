import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

const projectRoot = resolve(import.meta.dirname, '../../..')
const read = (path: string) => readFileSync(resolve(projectRoot, path), 'utf8')
const source = read('modules/hunt/components/HuntScreenshotCarousel.vue')
const script = source.slice(source.indexOf('<script'), source.indexOf('</script>'))
const template = source.slice(source.indexOf('<template>'), source.indexOf('</template>'))
const mainFrame = template.slice(0, template.indexOf('<Teleport'))
const expandedView = template.slice(template.indexOf('<Teleport'))

test('sin miniaturas ni temporizadores de precarga', () => {
  assert.ok(!source.includes('thumbnailUrl'))
  assert.ok(!script.includes('preloadThumbs'))
  assert.ok(!script.includes('requestIdleCallback'))
  assert.ok(!/\b150\b/.test(script))
})

test('carga eager y decoding sync en el marco y en la ampliada', () => {
  assert.ok(mainFrame.includes('loading="eager"'))
  assert.ok(mainFrame.includes('decoding="sync"'))
  assert.ok(expandedView.includes('loading="eager"'))
  assert.ok(expandedView.includes('decoding="sync"'))
  assert.ok(mainFrame.includes(`:fetchpriority="position === index ? 'auto' : 'low'"`))
})

test('ahorro de datos respetado', () => {
  assert.match(script, /connection\?\.saveData/)
  assert.ok(script.includes('near.has(position)'))
})

test('la captura pintada depende de ready', () => {
  assert.match(script, /ready\.value\.has\(id\)/)
  assert.ok(script.includes('shownId.value = id'))
  assert.ok(mainFrame.includes(`item.id === shownId ? 'opacity-100' : 'opacity-0'`))
  assert.ok(mainFrame.includes('@load="onLoad(item.id, $event)"'))
  assert.ok(mainFrame.includes('@error="markReady(item.id)"'))
})

test('la vista ampliada incluye prev/next y contador', () => {
  assert.ok(expandedView.includes('role="dialog"'))
  assert.ok(expandedView.includes('aria-modal="true"'))
  assert.ok(expandedView.includes('t?.screenshot_prev'))
  assert.ok(expandedView.includes('t?.screenshot_next'))
  assert.ok(expandedView.includes('{{ index + 1 }} / {{ media.length }}'))
})

test('teclado en window y limpieza con removeEventListener', () => {
  assert.ok(script.includes("window.addEventListener('keydown', onWindowKeydown)"))
  assert.ok(script.includes("window.removeEventListener('keydown', onWindowKeydown)"))
  assert.ok(script.includes("'ArrowLeft'"))
  assert.ok(script.includes("'ArrowRight'"))
  assert.ok(script.includes("'Escape'"))
  assert.ok(script.includes('if (expanded.value) return'))
  const unmount = script.slice(script.indexOf('onBeforeUnmount('))
  assert.ok(unmount.includes('removeEventListener'))
})
