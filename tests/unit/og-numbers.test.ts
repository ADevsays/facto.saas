import { describe, it } from 'node:test'
import assert from 'node:assert'
import { normalizeOgCount, formatOgCount } from '../../utils/ogNumbers'

describe('normalizeOgCount', () => {
  it('convierte ausentes y no numéricos en 0', () => {
    for (const v of [undefined, null, '', 'abc', NaN, Infinity, -5]) assert.strictEqual(normalizeOgCount(v), 0)
  })
  it('acepta números y strings ya formateados con separador de miles', () => {
    assert.strictEqual(normalizeOgCount(42), 42)
    assert.strictEqual(normalizeOgCount('1,234'), 1234)
    assert.strictEqual(normalizeOgCount('1.234'), 1234)
    assert.strictEqual(normalizeOgCount('12,345,678'), 12345678)
    assert.strictEqual(normalizeOgCount('1.5'), 1)
    assert.strictEqual(normalizeOgCount('-3'), 0)
    assert.strictEqual(normalizeOgCount(3.9), 3)
  })
})

describe('formatOgCount', () => {
  it('nunca devuelve NaN', () => {
    for (const v of [undefined, null, '', '1,234', 'x', NaN]) assert.ok(!formatOgCount(v).includes('NaN'))
  })
  it('formatea visitas ausentes como 0 y miles con separador', () => {
    assert.strictEqual(formatOgCount(undefined), '0')
    assert.strictEqual(formatOgCount(1234), '1,234')
    assert.strictEqual(formatOgCount('1,234'), '1,234')
  })
})
