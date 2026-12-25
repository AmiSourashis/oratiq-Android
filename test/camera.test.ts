import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activeStop, clampZoom, lensesOf, zoomLabel } from '../src/camera/zoom.ts'
import { readingTime, wordCount } from '../src/reading.ts'

const lens = (...types: string[]) => types.map((type) => ({ type }))

test('iPhone Pro back camera: .5, 1, 2 and 5, starting at 1', () => {
  const l = lensesOf({ minZoom: 1, maxZoom: 123, zoomLensSwitchFactors: [2, 10], physicalDevices: lens('ultra-wide-angle', 'wide-angle', 'telephoto') })
  assert.equal(l.base, 2)
  assert.deepEqual(l.stops.map((s) => zoomLabel(s, l.base)), ['.5', '1', '2', '5'])
  assert.equal(clampZoom(500, l), 30)
})

test('Android back camera counts from the main lens', () => {
  const l = lensesOf({ minZoom: 0.6, maxZoom: 30, zoomLensSwitchFactors: [], physicalDevices: lens('ultra-wide-angle', 'wide-angle') })
  assert.equal(l.base, 1)
  assert.deepEqual(l.stops.map((s) => zoomLabel(s, l.base)), ['.6', '1', '2'])
})

test('a fixed lens has no choice to offer', () => {
  const l = lensesOf({ minZoom: 1, maxZoom: 1, zoomLensSwitchFactors: [], physicalDevices: [] })
  assert.deepEqual(l.stops, [1])
})

test('the button below the current zoom is the active one', () => {
  assert.equal(activeStop(2.8, [1, 2, 4, 10]), 2)
  assert.equal(activeStop(1, [1, 2, 4, 10]), 1)
  assert.equal(zoomLabel(2.8, 2), '1.4')
})

test('counts words in every script, and gives a plain reading time', () => {
  assert.equal(wordCount("Don't stop, please."), 3)
  assert.equal(wordCount('नमस्ते दोस्तों'), 2)
  assert.equal(wordCount('  \n '), 0)
  assert.equal(readingTime(81), 'About 35 sec')
  assert.equal(readingTime(700), 'About 5 min')
})
