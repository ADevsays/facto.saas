import assert from 'node:assert/strict'
import test from 'node:test'
import { addDays, isMonday, isoWeekNumber, isoWeekYear, lastWeekStarts, launchWeekNumber, mondayOf, resolveWeekStart } from '../utils/week'

test('mondayOf returns the Monday of the Monday-to-Sunday week', () => {
  assert.equal(mondayOf('2026-11-14'), '2026-11-09')
  assert.equal(mondayOf('2026-11-09'), '2026-11-09')
  assert.equal(mondayOf('2026-11-15'), '2026-11-09')
})

test('isoWeekNumber numbers weeks with the ISO calendar', () => {
  assert.equal(isoWeekNumber('2026-11-09'), 46)
  assert.equal(isoWeekNumber('2026-09-28'), 40)
  assert.equal(isoWeekNumber('2026-01-05'), 2)
  assert.equal(isoWeekNumber('2025-12-29'), 1)
})

test('isoWeekYear uses the year of the Thursday of the week', () => {
  assert.equal(isoWeekYear('2025-12-29'), 2026)
  assert.equal(isoWeekYear('2026-11-09'), 2026)
})

test('resolveWeekStart keeps past Mondays and falls back to the current Monday', () => {
  assert.equal(resolveWeekStart('2026-11-02', '2026-11-14'), '2026-11-02')
  assert.equal(resolveWeekStart('2026-11-09', '2026-11-14'), '2026-11-09')
  assert.equal(resolveWeekStart('2026-11-16', '2026-11-14'), '2026-11-09')
  assert.equal(resolveWeekStart('2026-11-03', '2026-11-14'), '2026-11-09')
  assert.equal(resolveWeekStart('abc', '2026-11-14'), '2026-11-09')
  assert.equal(resolveWeekStart(undefined, '2026-11-14'), '2026-11-09')
})

test('resolveWeekStart rejects impossible dates and years before Hunt', () => {
  assert.equal(resolveWeekStart('2026-02-30', '2026-11-14'), '2026-11-09')
  assert.equal(resolveWeekStart('2026-13-01', '2026-11-14'), '2026-11-09')
  assert.equal(resolveWeekStart('0000-01-03', '2026-11-14'), '2026-11-09')
  assert.equal(resolveWeekStart('2023-01-02', '2026-11-14'), '2026-11-09')
  assert.equal(resolveWeekStart('2024-01-01', '2026-11-14'), '2024-01-01') // lunes de 2024: año válido
})

test('isMonday accepts only real ISO dates that fall on a Monday', () => {
  assert.equal(isMonday('2026-02-30'), false)
  assert.equal(isMonday('0000-01-03'), false)
  assert.equal(isMonday('2026-11-09'), true)
})

test('lastWeekStarts returns consecutive Mondays ending with the current week', () => {
  const weeks = lastWeekStarts('2026-11-09', 7)
  assert.deepEqual(weeks.map(isoWeekNumber), [40, 41, 42, 43, 44, 45, 46])
  assert.equal(weeks[6], '2026-11-09')
  assert.ok(weeks.every(isMonday))
})

test('addDays moves across month boundaries', () => {
  assert.equal(addDays('2026-11-27', 6), '2026-12-03')
})

test('launchWeekNumber counts from the first launch week', () => {
  assert.equal(launchWeekNumber('2026-11-16', '2026-11-16'), 1)
  assert.equal(launchWeekNumber('2026-12-07', '2026-11-16'), 4)
  assert.equal(launchWeekNumber('2026-11-09', '2026-11-16'), 1)
})
