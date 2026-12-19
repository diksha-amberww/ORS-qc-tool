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

function matchingClaude() {
  return {
    compareTitles: async () => ({
      score: 100,
      reason: 'same titles',
      inputTokens: 12,
      outputTokens: 4,
    }),
    compareImages: async () => ({
      score: 100,
      reason: 'same images',
      inputTokens: 80,
      outputTokens: 6,
    }),
  }
}

function compare(vendor, amazonListing, row, table = [], claude = matchingClaude()) {
  return compareListings(vendor, amazonListing, row, thresholds, table, claude)
}

test('compares only the six required fields and matches when all agree', async () => {
  const result = await compare(listing(), amazon(), { part_sku: '593-13904' })
  assert.deepEqual(
    result.comparisons.map((field) => field.key),
    ['title', 'brand', 'model', 'pack', 'upc', 'image'],
  )
  assert.equal(result.comparisons.every((field) => field.outcome === 'MATCH'), true)
  assert.equal(result.verdict, 'PASS')
  assert.equal(result.comparisons.some((field) => field.key === 'price'), false)
  assert.equal(result.inputTokens, 92)
  assert.equal(result.outputTokens, 10)
})

test('an unreadable pack size needs review instead of a guessed match', async () => {
  const result = await compare(listing({ packSize: '' }), amazon(), { part_sku: '593-13904' })
  const pack = result.comparisons.find((field) => field.key === 'pack')
  assert.equal(pack.sourceValue, '')
  assert.equal(pack.outcome, 'REVIEW')
  assert.equal(result.verdict, 'MANUAL_REVIEW')
})

test('a missing required field is not a match', async () => {
  const result = await compare(listing({ upc: '' }), amazon(), { part_sku: '593-13904' })
  const upc = result.comparisons.find((field) => field.key === 'upc')
  assert.equal(upc.outcome, 'MISMATCH')
  assert.equal(result.verdict, 'FAIL')
})

test('UPC compare ignores leading zeros but keeps original values', async () => {
  const result = await compare(
    listing({ upc: '00039404113146' }),
    amazon({ upc: '39404113146' }),
    { part_sku: '593-13904' },
  )
  const upc = result.comparisons.find((field) => field.key === 'upc')
  assert.equal(upc.outcome, 'MATCH')
  assert.equal(upc.sourceValue, '00039404113146')
  assert.equal(upc.targetValue, '39404113146')
})

test('one different field makes the product no match', async () => {
  const result = await compare(
    listing(),
    amazon({ modelNumber: '99999' }),
    { part_sku: '593-13904' },
  )
  const model = result.comparisons.find((field) => field.key === 'model')
  assert.equal(model.sourceValue, '13904')
  assert.equal(model.targetValue, '99999')
  assert.equal(model.outcome, 'MISMATCH')
  assert.equal(result.verdict, 'FAIL')
})

test('brand uses saved pairs and keeps the reason', async () => {
  const pairs = [{ vendorBrand: 'Porter Cable', amazonBrand: 'DEWALT' }]
  const paired = await compare(
    listing({ brand: 'Porter Cable' }),
    amazon({ brand: 'DEWALT' }),
    { part_sku: '593-13904' },
    pairs,
  )
  const brand = paired.comparisons.find((field) => field.key === 'brand')
  assert.equal(brand.outcome, 'MATCH')
  assert.equal(brand.reason, 'saved brand pair')

  const unknown = await compare(
    listing({ brand: 'Southwire' }),
    amazon({ brand: 'Acme' }),
    { part_sku: '593-13904' },
    pairs,
  )
  const unknownBrand = unknown.comparisons.find((field) => field.key === 'brand')
  assert.equal(unknownBrand.outcome, 'MISMATCH')
  assert.equal(unknownBrand.reason, 'different brand names')
  assert.equal(unknown.verdict, 'FAIL')
})

test('B3-3LB matches B33LB after stripping hyphens', async () => {
  const result = await compare(
    listing({ modelNumber: 'B3-3LB' }),
    amazon({ modelNumber: 'B33LB' }),
    { part_sku: '268-B3-3LB' },
  )
  const model = result.comparisons.find((field) => field.key === 'model')
  assert.equal(model.outcome, 'MATCH')
})

test('Amazon model 145 matches from the vendor title', async () => {
  const result = await compare(
    listing({
      title: '145 16"X3-1/8 MAGNESIUM',
      modelNumber: '14604',
    }),
    amazon({ modelNumber: '145' }),
    { part_sku: '462-14604' },
  )
  const model = result.comparisons.find((field) => field.key === 'model')
  assert.equal(model.outcome, 'MATCH')
})

test('Marshalltown MXS66D matches from the vendor title', async () => {
  const result = await compare(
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
  )
  const model = result.comparisons.find((field) => field.key === 'model')
  assert.equal(model.outcome, 'MATCH')
})

test('a missing image is a field fail and the row still finishes', async () => {
  let imageCalled = false
  const result = await compare(
    listing({ imageUrl: '' }),
    amazon(),
    { part_sku: '593-13904' },
    [],
    {
      compareTitles: matchingClaude().compareTitles,
      compareImages: async () => {
        imageCalled = true
        return matchingClaude().compareImages()
      },
    },
  )
  const image = result.comparisons.find((field) => field.key === 'image')
  assert.equal(imageCalled, false)
  assert.equal(image.outcome, 'MISMATCH')
  assert.equal(image.reason, 'missing image')
  assert.equal(result.verdict, 'FAIL')
})

test('Claude title and image scores use Settings thresholds', async () => {
  const result = await compare(listing(), amazon(), { part_sku: '593-13904' }, [], {
    compareTitles: async () => ({ score: 90, reason: 'same item', inputTokens: 10, outputTokens: 2 }),
    compareImages: async () => ({ score: 40, reason: 'different photo', inputTokens: 50, outputTokens: 3 }),
  })
  const title = result.comparisons.find((field) => field.key === 'title')
  const image = result.comparisons.find((field) => field.key === 'image')
  assert.equal(title.outcome, 'MATCH')
  assert.equal(title.score, 90)
  assert.equal(image.outcome, 'MISMATCH')
  assert.equal(image.score, 40)
  assert.equal(result.verdict, 'FAIL')
  assert.equal(result.inputTokens, 60)
  assert.equal(result.outputTokens, 5)
})

test('missing Claude key marks title and image as REVIEW and continues', async () => {
  const result = await compare(listing(), amazon(), { part_sku: '593-13904' }, [], {
    compareTitles: async () => ({ error: 'Claude API key is not stored', inputTokens: 0, outputTokens: 0 }),
    compareImages: async () => ({ error: 'Claude API key is not stored', inputTokens: 0, outputTokens: 0 }),
  })
  const title = result.comparisons.find((field) => field.key === 'title')
  const image = result.comparisons.find((field) => field.key === 'image')
  const upc = result.comparisons.find((field) => field.key === 'upc')
  assert.equal(title.outcome, 'REVIEW')
  assert.equal(image.outcome, 'REVIEW')
  assert.equal(upc.outcome, 'MATCH')
  assert.equal(result.verdict, 'MANUAL_REVIEW')
  assert.equal(result.inputTokens, 0)
})

test('image download failure still scores the title', async () => {
  const result = await compare(listing(), amazon(), { part_sku: '593-13904' }, [], {
    compareTitles: async () => ({ score: 88, reason: 'same titles', inputTokens: 15, outputTokens: 4 }),
    compareImages: async () => ({ error: 'Image HTTP 404', inputTokens: 0, outputTokens: 0 }),
  })
  const title = result.comparisons.find((field) => field.key === 'title')
  const image = result.comparisons.find((field) => field.key === 'image')
  assert.equal(title.outcome, 'MATCH')
  assert.equal(title.score, 88)
  assert.equal(image.outcome, 'REVIEW')
  assert.equal(image.reason, 'Image HTTP 404')
  assert.equal(result.inputTokens, 15)
  assert.equal(result.outputTokens, 4)
})

test('image score below threshold is strictly MISMATCH (NO) and omits reason when score-only', async () => {
  const result = await compareListings(
    listing({ brand: 'Bosch Power Tools', modelNumber: '48-00-5021' }),
    amazon({ brand: 'Bosch', modelNumber: 'Milwaukee - 48-00-5021' }),
    { part_sku: '495-48-00-5021' },
    { titleSimilarityPercent: 15, imageSimilarityPercent: 60 },
    [],
    {
      compareTitles: async () => ({ score: 42, reason: 'same pad', inputTokens: 10, outputTokens: 5 }),
      compareImages: async () => ({ score: 55, inputTokens: 80, outputTokens: 6 }),
    },
  )
  const brand = result.comparisons.find((field) => field.key === 'brand')
  const model = result.comparisons.find((field) => field.key === 'model')
  const title = result.comparisons.find((field) => field.key === 'title')
  const image = result.comparisons.find((field) => field.key === 'image')
  assert.equal(brand.outcome, 'MATCH')
  assert.equal(model.outcome, 'MATCH')
  assert.equal(title.outcome, 'MATCH')
  assert.equal(image.outcome, 'MISMATCH')
  assert.equal(image.score, 55)
  assert.equal(image.reason, undefined)
  assert.equal(result.verdict, 'FAIL')
})
