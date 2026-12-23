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

test('miniaturas con key por id, visibles solo si hay precarga o es la activa', () => {
  assert.ok(mainFrame.includes(':key="`thumb-${item.id}`"'))
  assert.ok(script.includes('preloadThumbs.value || position === index.value'))
  assert.ok(script.includes('const preloadThumbs = ref(false)'))
})

test('capturas grandes con key por id y solo las pedidas (requested)', () => {
  assert.ok(mainFrame.includes(':key="`full-${item.id}`"'))
  assert.ok(script.includes('requested.value.has(item.id)'))
  assert.ok(script.includes('setTimeout(() => requested.value.add(id), 150)'))
})

test('ahorro de datos desactiva la precarga de miniaturas', () => {
  assert.match(script, /connection\?\.saveData/)
  assert.ok(script.includes('timeout: 2000'))
  assert.ok(script.includes('cancelIdleCallback'))
})

test('el marco principal no usa current.webpUrl sin key', () => {
  assert.ok(!mainFrame.includes(':src="current.webpUrl"'))
})
