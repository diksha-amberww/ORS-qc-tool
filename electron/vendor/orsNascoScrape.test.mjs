import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import {
  classifyOrsNascoProductHttpError,
  orsNascoProductUrl,
  parseOrsNascoProductHtml,
  parseStandardPack,
  standardPackTextFromPrice,
} from './orsNascoScrape.mjs'

const fixture = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../HTML/response.html'),
  'utf8',
)

test('parses the saved 593-13904 product page', () => {
  const result = parseOrsNascoProductHtml(fixture, '593-13904')
  assert.equal(result.ok, true)
  if (!result.ok) return

  assert.equal(result.extract.sku, '593-13904')
  assert.equal(
    result.extract.title,
    'Quicksand™ Hook and Loop Standard Pad, 5 in dia, Screw Mount, Includes 5 Dust Holes',
  )
  assert.equal(result.extract.brand, 'PORTER CABLE')
  assert.equal(result.extract.modelNumber, '13904')
  assert.equal(result.extract.rawAttributes.manufacturerPartNumber, '13904')
  assert.equal(result.extract.upc, '00039404111258')
  assert.equal(result.extract.rawAttributes.rawUpc, '00039404111258')
  assert.equal(result.extract.packSize, '1')
  assert.equal(result.extract.rawAttributes.packNeedsReview, false)
  assert.equal(result.extract.rawAttributes.standardPack, '')
  assert.equal(result.extract.rawAttributes.priceUsd, 19.689)
  assert.equal(
    result.extract.imageUrl,
    'https://s3.amazonaws.com/orsnasco/product/271871_LG-593_13904.jpg',
  )
  assert.equal(result.extract.pageUrl, 'https://www.orsnasco.com/product/593-13904')
  assert.equal(result.extract.line, '')
  assert.match(result.extract.rawAttributes.description, /Hook-and-loop closure/)
  assert.match(result.extract.rawAttributes.specifications, /Country of Origin: United States/)
  assert.match(result.extract.rawAttributes.specifications, /For Model: 333/)
  assert.match(result.extract.rawAttributes.specifications, /Wt\.: 0\.80 lb/)
  assert.match(result.extract.rawAttributes.breadcrumbs, /Disc Sander Parts & Accessories/)
  assert.equal(result.extract.rawAttributes.unitOfMeasure, 'EA')
  assert.equal(result.extract.rawAttributes.vendorCode, '119357')
  assert.equal(result.extract.rawAttributes.templatePlaceholder, undefined)
})

test('rejects a product code that does not match the requested SKU', () => {
  const swapped = fixture.replace('"code" : "593-13904"', '"code" : "999-00000"')
  const result = parseOrsNascoProductHtml(swapped, '593-13904')
  assert.equal(result.ok, false)
  if (result.ok) return
  assert.match(result.error, /999-00000/)
  assert.match(result.error, /593-13904/)
})

test('rejects HTML with no product record', () => {
  const result = parseOrsNascoProductHtml('<html><body>Login</body></html>', '593-13904')
  assert.equal(result.ok, false)
  if (result.ok) return
  assert.match(result.error, /Product record was not in the page HTML/)
})

test('reads a rendered Standard Pack value', () => {
  const withPack = fixture.replace(
    /class="cv-price-value cp-standardpack"><\/span>/,
    'class="cv-price-value cp-standardpack">12 EA / CS</span>',
  )
  const result = parseOrsNascoProductHtml(withPack, '593-13904')
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.extract.packSize, '12')
  assert.equal(result.extract.rawAttributes.pack_unit, 'EA')
  assert.equal(result.extract.rawAttributes.per_unit, 'CS')
  assert.equal(result.extract.rawAttributes.standardPack, '12 EA / CS')
  assert.equal(result.extract.rawAttributes.packNeedsReview, false)
})

test('builds Standard Pack from the price payload the page uses', () => {
  const text = standardPackTextFromPrice({
    wholeUnit: 'EA',
    unitSellForPrice: 'EA',
    unitConversions: [{ units: 'EA', unitConversion: '1.0' }],
  })
  assert.equal(text, '1 EA / EA')
  const result = parseOrsNascoProductHtml(fixture, '593-13904', {
    wholeUnit: 'BIT',
    unitSellForPrice: 'BIT',
    unitConversions: [{ units: 'BIT', unitConversion: '1' }],
  })
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.extract.packSize, '1')
  assert.equal(result.extract.rawAttributes.pack_unit, 'BIT')
  assert.equal(result.extract.rawAttributes.per_unit, 'BIT')
  assert.equal(result.extract.rawAttributes.standardPack, '1 BIT / BIT')
})

test('uses the UPC CODE label when it is digits and otherwise keeps upcCode', () => {
  const withLabel = fixture.replace(
    /(<span class="cv-attribute__label">UPC CODE<\/span>\s*<span class="cv-attribute__value">)[\s\S]*?(<\/span>)/,
    '$1029892017880$2',
  )
  const labeled = parseOrsNascoProductHtml(withLabel, '593-13904')
  assert.equal(labeled.ok, true)
  if (!labeled.ok) return
  assert.equal(labeled.extract.upc, '029892017880')
  assert.equal(labeled.extract.rawAttributes.rawUpc, '00039404111258')
})

test('parses Standard Pack formats without guessing', () => {
  assert.deepEqual(parseStandardPack('Standard Pack: 1 EA / EA'), {
    packSize: '1',
    pack_unit: 'EA',
    per_unit: 'EA',
    standardPack: 'Standard Pack: 1 EA / EA',
    packNeedsReview: false,
  })
  assert.equal(parseStandardPack('  2.5 ft/bx ').packSize, '2.5')
  assert.equal(parseStandardPack('1,000 PK / CS').packSize, '1000')
  assert.equal(parseStandardPack('1,000 PK / CS').pack_unit, 'PK')
  const bad = parseStandardPack('1 per box')
  assert.equal(bad.packSize, '')
  assert.equal(bad.pack_unit, '')
  assert.equal(bad.per_unit, '')
  assert.equal(bad.standardPack, '1 per box')
  assert.equal(bad.packNeedsReview, true)
  assert.equal(parseStandardPack('').packNeedsReview, true)
})

test('replaces slashes with underscores in ORS NASCO product URLs', () => {
  assert.equal(
    orsNascoProductUrl('112-6010/XL'),
    'https://www.orsnasco.com/product/112-6010_XL',
  )
  assert.equal(
    orsNascoProductUrl('593-13904'),
    'https://www.orsnasco.com/product/593-13904',
  )
})

test('treats HTTP 400 and 404 as non-retryable, not a network/session failure', () => {
  const pageUrl = 'https://www.orsnasco.com/product/305-874751-1003'
  const badReq = classifyOrsNascoProductHttpError(400, pageUrl)
  assert.equal(badReq.ok, false)
  assert.equal(badReq.kind, 'bad_request')
  assert.match(badReq.error, /HTTP 400/)

  const missing = classifyOrsNascoProductHttpError(404, pageUrl)
  assert.equal(missing.ok, false)
  assert.equal(missing.kind, 'not_found')
  assert.match(missing.error, /HTTP 404/)

  const auth = classifyOrsNascoProductHttpError(401, pageUrl)
  assert.equal(auth.kind, 'authentication')

  const blocked = classifyOrsNascoProductHttpError(429, pageUrl)
  assert.equal(blocked.kind, 'blocked')

  const server = classifyOrsNascoProductHttpError(503, pageUrl)
  assert.equal(server.kind, 'network')
})
