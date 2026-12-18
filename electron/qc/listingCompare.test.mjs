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

test('UPC compare ignores leading zeros but keeps original values', () => {
  const result = compareListings(
    listing({ upc: '00039404113146' }),
    amazon({ upc: '39404113146' }),
    { part_sku: '593-13904' },
    thresholds,
    [],
  )
  const upc = result.comparisons.find((field) => field.key === 'upc')
  assert.equal(upc.outcome, 'MATCH')
  assert.equal(upc.sourceValue, '00039404113146')
  assert.equal(upc.targetValue, '39404113146')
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

test('brand uses saved pairs and keeps the reason', () => {
  const pairs = [{ vendorBrand: 'Porter Cable', amazonBrand: 'DEWALT' }]
  const paired = compareListings(
    listing({ brand: 'Porter Cable' }),
    amazon({ brand: 'DEWALT' }),
    { part_sku: '593-13904' },
    thresholds,
    pairs,
  )
  const brand = paired.comparisons.find((field) => field.key === 'brand')
  assert.equal(brand.outcome, 'MATCH')
  assert.equal(brand.reason, 'saved brand pair')

  const unknown = compareListings(
    listing({ brand: 'Southwire' }),
    amazon({ brand: 'Acme' }),
    { part_sku: '593-13904' },
    thresholds,
    pairs,
  )
  const unknownBrand = unknown.comparisons.find((field) => field.key === 'brand')
  assert.equal(unknownBrand.outcome, 'MISMATCH')
  assert.equal(unknownBrand.reason, 'different brand names')
  assert.equal(unknown.verdict, 'FAIL')
})

test('B3-3LB matches B33LB after stripping hyphens', () => {
  const result = compareListings(
    listing({ modelNumber: 'B3-3LB' }),
    amazon({ modelNumber: 'B33LB' }),
    { part_sku: '268-B3-3LB' },
    thresholds,
    [],
  )
  const model = result.comparisons.find((field) => field.key === 'model')
  assert.equal(model.outcome, 'MATCH')
})

test('Amazon model 145 matches from the vendor title', () => {
  const result = compareListings(
    listing({
      title: '145 16"X3-1/8 MAGNESIUM',
      modelNumber: '14604',
    }),
    amazon({ modelNumber: '145' }),
    { part_sku: '462-14604' },
    thresholds,
    [],
  )
  const model = result.comparisons.find((field) => field.key === 'model')
  assert.equal(model.outcome, 'MATCH')
})

test('Marshalltown MXS66D matches from the vendor title', () => {
  const result = compareListings(
    listing({
      title: 'MXS66D 16"X4" FINISHING',
      modelNumber: 'OTHER',
      brand: 'Marshalltown',
    }),
    amazon({
      title: 'MXS66D 16"X4" FINISHING',
      modelNumber: 'Marshalltown - MXS66D',
      brand: 'Marshalltown',
    }),
    { part_sku: 'MXS66D' },
    thresholds,
    [],
  )
  const model = result.comparisons.find((field) => field.key === 'model')
  assert.equal(model.outcome, 'MATCH')
})

test('a missing image is a field fail and the row still finishes', () => {
  const result = compareListings(
    listing({ imageUrl: '' }),
    amazon(),
    { part_sku: '593-13904' },
    thresholds,
    [],
  )
  const image = result.comparisons.find((field) => field.key === 'image')
  assert.equal(image.outcome, 'MISMATCH')
  assert.equal(image.reason, 'missing image')
  assert.equal(result.verdict, 'FAIL')
})
