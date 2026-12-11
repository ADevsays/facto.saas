import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import {
  POPULAR_CATEGORIES_DEFAULT_LIMIT,
  POPULAR_CATEGORIES_MAX_LIMIT,
  aggregatePopularCategories,
  normalizePopularLimit,
  type PopularCategoryRow
} from '../utils/popular-categories'

const projectRoot = resolve(import.meta.dirname, '../../..')
const readProjectFile = (path: string) => readFileSync(resolve(projectRoot, path), 'utf8')

const cat = (slug: string, name = slug) => ({ slug, name })

test('popular categories are ranked by the summed views of their startups', () => {
  const rows: PopularCategoryRow[] = [
    { views: 10, categories: [cat('ventas', 'Ventas')] },
    { views: 300, categories: [cat('restaurantes', 'Restaurantes')] },
    { views: 50, categories: [cat('ventas', 'Ventas')] },
    { views: '70', categories: [cat('crm', 'CRM')] }
  ]
  assert.deepEqual(aggregatePopularCategories(rows).map(item => [item.slug, item.views, item.startups]), [
    ['restaurantes', 300, 1],
    ['crm', 70, 1],
    ['ventas', 60, 2]
  ])
})

test('a startup with several categories contributes its views to each one once', () => {
  const rows: PopularCategoryRow[] = [
    { views: 40, categories: [cat('ai'), cat('marketing'), cat('ai')] }
  ]
  const result = aggregatePopularCategories(rows)
  assert.equal(result.length, 2)
  assert.ok(result.every(item => item.views === 40 && item.startups === 1))
})

test('ties are broken by startup count and then alphabetically', () => {
  const rows: PopularCategoryRow[] = [
    { views: 10, categories: [cat('b', 'Beta')] },
    { views: 10, categories: [cat('a', 'Alfa')] },
    { views: 5, categories: [cat('c', 'Gamma')] },
    { views: 5, categories: [cat('c', 'Gamma')] }
  ]
  assert.deepEqual(aggregatePopularCategories(rows).map(item => item.slug), ['c', 'a', 'b'])
})

test('invalid views, missing categories and empty input do not break the aggregation', () => {
  const rows: PopularCategoryRow[] = [
    { views: null, categories: [cat('seguridad')] },
    { views: 'abc', categories: cat('seguridad') },
    { views: -20, categories: [cat('salud')] },
    { views: 99, categories: null },
    { views: 99, categories: [] }
  ]
  assert.deepEqual(aggregatePopularCategories(rows).map(item => [item.slug, item.views]), [['seguridad', 0], ['salud', 0]])
  assert.deepEqual(aggregatePopularCategories([]), [])
})

test('the limit is normalized and applied', () => {
  assert.equal(normalizePopularLimit(undefined), POPULAR_CATEGORIES_DEFAULT_LIMIT)
  assert.equal(normalizePopularLimit('abc'), POPULAR_CATEGORIES_DEFAULT_LIMIT)
  assert.equal(normalizePopularLimit(0), POPULAR_CATEGORIES_DEFAULT_LIMIT)
  assert.equal(normalizePopularLimit('3'), 3)
  assert.equal(normalizePopularLimit(9999), POPULAR_CATEGORIES_MAX_LIMIT)

  const rows: PopularCategoryRow[] = Array.from({ length: 30 }, (_, index) => ({ views: index, categories: [cat(`c${index}`)] }))
  assert.equal(aggregatePopularCategories(rows).length, POPULAR_CATEGORIES_DEFAULT_LIMIT)
  assert.equal(aggregatePopularCategories(rows, 3).length, 3)
  assert.equal(aggregatePopularCategories(rows, 1000).length, POPULAR_CATEGORIES_MAX_LIMIT)
})

test('the popular categories endpoint only counts published startups through the saas_categories relation', () => {
  const endpoint = readProjectFile('server/api/categories/popular.get.ts')
  assert.match(endpoint, /\.eq\('status', 'published'\)/)
  assert.match(endpoint, /categories!saas_categories!inner/)
})

test('the right rail renders popular categories as pills linking to /saas/categoria', () => {
  const rail = readProjectFile('modules/ads/sections/AdsRightRailSection.vue')
  const card = readProjectFile('modules/ads/components/PopularCategoriesCard.vue')
  assert.match(rail, /<PopularCategoriesCard/)
  assert.match(card, /\/api\/categories\/popular/)
  assert.match(card, /localePath\(`\/saas\/categoria\/\$\{[^}]+\}`\)/)
  assert.match(card, /rounded-full/)
})
