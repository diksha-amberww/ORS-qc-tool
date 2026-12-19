import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyVendorListingExtract, vendorScrapeFailurePayload } from './researchMissResult.mjs'

test('vendor 404 payload keeps the Amazon extract', () => {
  const amazon = {
    source: 'amazon',
    asin: 'B00002N67R',
    title: 'Test Amazon Title',
    brand: 'Marshalltown',
    modelNumber: '145',
    packSize: '1',
    upc: '123',
    imageUrl: 'https://example.com/a.jpg',
    listingUrl: 'https://www.amazon.com/dp/B00002N67R',
    rawAttributes: {},
  }
  const payload = vendorScrapeFailurePayload(
    { part_sku: '305-874751-1003', asin: 'B00002N67R' },
    'Product page https://www.orsnasco.com/product/305-874751-1003 returned HTTP 404.',
    'not_found',
    amazon,
  )

  assert.equal(payload.ok, false)
  assert.equal(payload.phase, 'vendor')
  assert.equal(payload.kind, 'not_found')
  assert.equal(payload.amazonExtract.asin, 'B00002N67R')
  assert.equal(payload.amazonExtract.title, 'Test Amazon Title')
  assert.equal(payload.vendorExtract.sku, '305-874751-1003')
  assert.equal(payload.vendorExtract.rawAttributes.listingFound, false)
  assert.match(payload.vendorExtract.pageUrl, /305-874751-1003/)
})

test('empty vendor extract has no listing fields', () => {
  const vendor = emptyVendorListingExtract('305-874751-1003', 'HTTP 404', 'not_found')
  assert.equal(vendor.title, '')
  assert.equal(vendor.brand, '')
  assert.equal(vendor.modelNumber, '')
  assert.equal(vendor.rawAttributes.scrapeKind, 'not_found')
})
