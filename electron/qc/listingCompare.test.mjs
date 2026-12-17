import assert from 'node:assert/strict'
import test from 'node:test'
import { compareListings } from './listingCompare.mjs'

const thresholds = { titleSimilarityPercent: 70, imageSimilarityPercent: 70 }

function listing(overrides = {}) {
  return {
    source: 'vendor_website',
    sku: '593-13904',
    title: 'Quicksand Hook and Loop Standard Pad',
    brand: 'PORTER CABLE',
    line: '',
    modelNumber: '13904',
    packSize: '1 per box',
    upc: '00039404111258',
    imageUrl: 'https://s3.amazonaws.com/orsnasco/product/271871_LG-593_13904.jpg',
    pageUrl: 'https://www.orsnasco.com/product/593-13904',
    rawAttributes: {},
    ...overrides,
  }
}

function amazon(overrides = {}) {
  return {
    source: 'amazon',
    asin: 'B000000000',
    title: 'Quicksand Hook and Loop Standard Pad',
    brand: 'Porter Cable',
    modelNumber: '13904',
    packSize: '1 per box',
    upc: '00039404111258',
    imageUrl: 'https://s3.amazonaws.com/orsnasco/product/271871_LG-593_13904.jpg',
    listingUrl: 'https://www.amazon.com/dp/B000000000',
    rawAttributes: {},
    ...overrides,
  }
}

test('compares only the six required fields and matches when all agree', () => {
  const result = compareListings(listing(), amazon(), { part_sku: '593-13904' }, thresholds, [])
  assert.deepEqual(
    result.comparisons.map((field) => field.key),
    ['title', 'brand', 'model', 'pack', 'upc', 'image'],
  )
  assert.equal(result.comparisons.every((field) => field.outcome === 'MATCH'), true)
  assert.equal(result.verdict, 'PASS')
  assert.equal(result.comparisons.some((field) => field.key === 'price'), false)
})

test('an unreadable pack size needs review instead of a guessed match', () => {
  const result = compareListings(listing({ packSize: '' }), amazon(), { part_sku: '593-13904' }, thresholds, [])
  const pack = result.comparisons.find((field) => field.key === 'pack')
  assert.equal(pack.sourceValue, '')
  assert.equal(pack.outcome, 'REVIEW')
  assert.equal(result.verdict, 'MANUAL_REVIEW')
})

test('a missing required field is not a match', () => {
  const result = compareListings(listing({ upc: '' }), amazon(), { part_sku: '593-13904' }, thresholds, [])
  const upc = result.comparisons.find((field) => field.key === 'upc')
  assert.equal(upc.outcome, 'MISMATCH')
  assert.equal(result.verdict, 'FAIL')
})

test('one different field makes the product no match', () => {
  const result = compareListings(
    listing(),
    amazon({ modelNumber: '99999' }),
    { part_sku: '593-13904' },
    thresholds,
    [],
  )
  const model = result.comparisons.find((field) => field.key === 'model')
  assert.equal(model.sourceValue, '13904')
  assert.equal(model.targetValue, '99999')
  assert.equal(model.outcome, 'MISMATCH')
  assert.equal(result.verdict, 'FAIL')
})
