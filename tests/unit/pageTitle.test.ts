import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatPageTitle } from '../../utils/pageTitle'

test('formatPageTitle', () => {
  assert.equal(formatPageTitle(undefined), 'Facto')
  assert.equal(formatPageTitle(''), 'Facto')
  assert.equal(formatPageTitle('Facto'), 'Facto')
  assert.equal(formatPageTitle('Facto | Facto'), 'Facto')
  assert.equal(formatPageTitle('Hunt de startups | Facto'), 'Hunt de startups | Facto')
  assert.equal(formatPageTitle('Hunt de startups | Facto | Facto'), 'Hunt de startups | Facto')
  assert.equal(formatPageTitle('Todos los lanzamientos |Facto|  Facto '), 'Todos los lanzamientos | Facto')
  assert.equal(formatPageTitle('Lanzamientos de la semana'), 'Lanzamientos de la semana | Facto')
  assert.equal(formatPageTitle('Estadísticas de Facto Hoy: Facturación Real'), 'Estadísticas de Facto Hoy: Facturación Real')
  assert.equal(formatPageTitle('Nombre | Facto Hunt'), 'Nombre | Facto Hunt')
  assert.equal(formatPageTitle('FactoPay — Software de Ventas 2026 | Facto'), 'FactoPay — Software de Ventas 2026 | Facto')
  assert.equal(formatPageTitle('Explora las Startups SaaS Más Exitosas', false), 'Explora las Startups SaaS Más Exitosas')
  assert.equal(formatPageTitle('Explora las Startups SaaS Más Exitosas | Facto | Facto', false), 'Explora las Startups SaaS Más Exitosas | Facto')
})
