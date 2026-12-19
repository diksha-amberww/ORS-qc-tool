import assert from 'node:assert/strict'
import test from 'node:test'
import { compareListings } from './listingCompare.mjs'

const thresholds = { titleSimilarityPercent: 70, imageSimilarityPercent: 70 }

test('successful listings still PASS when all required fields match', async () => {
  const vendor = {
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
  }
  const amazon = {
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
  }
  const result = await compareListings(vendor, amazon, { part_sku: '593-13904' }, thresholds, [], {
    compareTitles: async () => ({ score: 100, reason: 'same titles', inputTokens: 1, outputTokens: 1 }),
    compareImages: async () => ({ score: 100, reason: 'same images', inputTokens: 1, outputTokens: 1 }),
  })
  assert.equal(result.verdict, 'PASS')
  assert.equal(result.comparisons.every((field) => field.outcome === 'MATCH'), true)
})
