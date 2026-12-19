import assert from 'node:assert/strict'
import test from 'node:test'
import { buildOrsNascoExportValues, ORS_NASCO_EXPORT_HEADERS } from './orsNascoExport.ts'
import type { QcResult } from '../types/qc.ts'

function sampleResult(overrides: Partial<QcResult> = {}): QcResult {
  return {
    id: '268-E3-11',
    identity: [
      { key: 'sku', label: 'SKU', value: '268-E3-11' },
      { key: 'listing_id', label: 'ASIN', value: 'B00002N5NE' },
      { key: 'brand', label: 'Brand', value: 'ESTWING' },
    ],
    verdict: 'FAIL',
    comparisons: [
      {
        key: 'title',
        label: 'Title',
        sourceValue: 'Vendor Title',
        targetValue: 'Amazon Title',
        outcome: 'MATCH',
        score: 72,
        reason: 'same hammers',
      },
      {
        key: 'brand',
        label: 'Brand Name',
        sourceValue: 'Estwing',
        targetValue: 'Estwing',
        outcome: 'MATCH',
        reason: 'exact same name',
      },
      {
        key: 'model',
        label: 'Model Number',
        sourceValue: 'E3-11',
        targetValue: 'E3-11',
        outcome: 'MATCH',
        reason: 'normalized model',
      },
      {
        key: 'pack',
        label: 'Pack Size',
        sourceValue: '1',
        targetValue: '1',
        outcome: 'MATCH',
      },
      {
        key: 'upc',
        label: 'UPC',
        sourceValue: '111',
        targetValue: '034139622215',
        outcome: 'MISMATCH',
      },
      {
        key: 'image',
        label: 'Image',
        sourceValue: 'https://vendor/a.jpg',
        targetValue: 'https://amazon/b.jpg',
        outcome: 'MISMATCH',
        score: 15,
        reason: 'different photos',
      },
    ],
    sourceRawExtract: {
      sku: '268-E3-11',
      title: 'Vendor Title',
      modelNumber: 'E3-11',
      packSize: '1',
      pageUrl: 'https://www.orsnasco.com/product/268-E3-11',
      rawAttributes: {
        unitOfMeasure: 'EA',
        pack_unit: 'EA',
        standardPack: '1 EA',
        per_unit: '1',
        description: 'Vendor desc',
        specifications: 'Size: 14 oz; Country of Origin: US',
        breadcrumbs: 'Tools > Hammers > Drywall',
        priceUsd: 12.5,
      },
    },
    targetRawExtract: {
      asin: 'B00002N5NE',
      title: 'Amazon Title',
      upc: '034139622215',
      packSize: '1',
      listingUrl: 'https://www.amazon.com/dp/B00002N5NE',
      rawAttributes: {
        priceUsd: 0,
        spApi: {
          productTypes: [{ productType: 'HAMMER' }],
          attributes: {
            size: [{ value: '14 oz' }],
            number_of_items: [{ value: '1' }],
            item_package_quantity: [{ value: '1' }],
            unit_count: [{ value: '1' }],
            list_price: [{ value: '19.99' }],
          },
        },
      },
    },
    inputRow: {
      part_sku: '268-E3-11',
      asin: 'B00002N5NE',
      upc: '999000111222',
    },
    ...overrides,
  }
}

function value(result: QcResult, header: string): string {
  const index = ORS_NASCO_EXPORT_HEADERS.indexOf(header as (typeof ORS_NASCO_EXPORT_HEADERS)[number])
  return buildOrsNascoExportValues(result)[index]
}

test('required headers stay in the specified order', () => {
  assert.deepEqual(ORS_NASCO_EXPORT_HEADERS.slice(0, 29), [
    'ASIN',
    'VENDOR MODEL',
    'VERDICT',
    'Pack Size Vendor',
    'Pack Size Amazon',
    'Pack Size Result (YES/NO)',
    'Brand Vendor',
    'Brand Amazon',
    'Brand Result (YES/NO)',
    'Title Vendor',
    'Title Amazon',
    'Title Result',
    'Title Comparison (YES/NO)',
    'Model Number Vendor',
    'Model Number Amazon',
    'Model Number Result',
    'UPC Vendor',
    'UPC Amazon',
    'UPC Result',
    'Image Comparison Percentage',
    'Image Result',
    'All available Pack Size-related attributes from Vendor',
    'All available Pack Size-related attributes from Amazon',
    'Specifications Full List Amazon',
    'Specifications Full List Vendor',
    'Specifications Result (YES/NO)',
    'Description Vendor',
    'Description Amazon',
    'Description Result (YES/NO)',
  ])
})

test('maps QC, vendor, amazon, and input-sheet values without placeholders', () => {
  const result = sampleResult()
  assert.equal(value(result, 'ASIN'), 'B00002N5NE')
  assert.equal(value(result, 'VENDOR MODEL'), 'E3-11')
  assert.notEqual(value(result, 'VENDOR MODEL'), '268-E3-11')
  assert.equal(value(result, 'Vendor SKU'), '268-E3-11')
  assert.equal(value(result, 'VERDICT'), 'FAIL')
  assert.equal(value(sampleResult({ verdict: 'PASS' }), 'VERDICT'), 'PASS')
  assert.equal(value(result, 'Vendor Raw Pack'), '1 EA')
  assert.ok(ORS_NASCO_EXPORT_HEADERS.indexOf('Vendor Raw Pack') >= 29)
  assert.equal(
    value(
      sampleResult({
        sourceRawExtract: {
          sku: '268-E3-11',
          rawAttributes: { pack_unit: 'EA', per_unit: 'CT' },
        },
      }),
      'Vendor Raw Pack',
    ),
    'EA/CT',
  )
  assert.equal(value(result, 'Authorized'), '')
  assert.equal(value(result, 'Vendor Min Order'), '')
  assert.equal(value(result, 'UPC Vendor'), '999000111222')
  assert.equal(value(result, 'UPC Amazon'), '034139622215')
  assert.equal(value(result, 'UPC Result'), 'NO')
  assert.equal(value(result, 'Brand Result (YES/NO)'), 'YES')
  assert.equal(value(result, 'Title Result'), 'same hammers')
  assert.equal(value(result, 'Title Comparison (YES/NO)'), 'YES')
  assert.equal(value(result, 'Image Result'), 'NO')
  assert.equal(value(result, 'Image Comparison Percentage'), '15')
  assert.equal(value(result, 'Title Comparison Percentage'), '72')
  assert.equal(value(result, 'Title Comparison Reason'), 'same hammers')
  assert.equal(value(result, 'Image Comparison Reason'), 'different photos')
  assert.equal(value(result, 'Item Size Vendor'), '14 oz')
  assert.equal(value(result, 'Item Size Amazon'), '14 oz')
  assert.equal(value(result, 'Item Size Result (YES/NO)'), 'YES')
  assert.equal(value(result, 'Vendor Product Type'), 'Drywall')
  assert.equal(value(result, 'Amazon Number of Items'), '1')
  assert.equal(value(result, 'Amazon URL'), 'https://www.amazon.com/dp/B00002N5NE')
  assert.equal(value(result, 'Vendor Product URL'), 'https://www.orsnasco.com/product/268-E3-11')
  assert.equal(value(result, 'Price Vendor'), '12.5')
  assert.equal(value(result, 'Price Amazon'), '19.99')
  assert.equal(value(result, 'Amazon Product Types'), 'HAMMER')
  assert.match(
    value(result, 'All available Pack Size-related attributes from Vendor'),
    /packSize: 1/,
  )
  assert.match(
    value(result, 'All available Pack Size-related attributes from Amazon'),
    /number_of_items: 1/,
  )
  assert.equal(value(result, 'Specifications Full List Vendor'), 'Size: 14 oz; Country of Origin: US')
  assert.match(value(result, 'Specifications Full List Amazon'), /size: 14 oz/)
})

test('uses a blank cell when data is missing and does not invent values', () => {
  const result = sampleResult({
    inputRow: { part_sku: '268-E3-11', asin: 'B00002N5NE' },
    sourceRawExtract: { sku: '268-E3-11', rawAttributes: {} },
    targetRawExtract: { asin: 'B00002N5NE', rawAttributes: { priceUsd: 0 } },
    comparisons: [
      {
        key: 'title',
        label: 'Title',
        sourceValue: '—',
        targetValue: '',
        outcome: 'REVIEW',
      },
    ],
  })
  assert.equal(value(result, 'UPC Vendor'), '')
  assert.equal(value(result, 'Title Vendor'), '')
  assert.equal(value(result, 'VENDOR MODEL'), '')
  assert.equal(value(result, 'Image Comparison Percentage'), '')
  assert.equal(value(result, 'Price Amazon'), '')
  assert.equal(value(result, 'Vendor Raw Pack'), '')
  assert.equal(value(result, 'Authorized'), '')
})

test('each result has one complete row with the same column count as the header', () => {
  const first = buildOrsNascoExportValues(sampleResult())
  const second = buildOrsNascoExportValues(
    sampleResult({
      identity: [
        { key: 'sku', label: 'SKU', value: 'SKU-2' },
        { key: 'listing_id', label: 'ASIN', value: 'B000000002' },
      ],
    }),
  )
  assert.equal(first.length, ORS_NASCO_EXPORT_HEADERS.length)
  assert.equal(second.length, ORS_NASCO_EXPORT_HEADERS.length)
  assert.equal(first[0], 'B00002N5NE')
  assert.equal(second[0], 'B000000002')
})
