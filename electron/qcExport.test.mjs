import assert from 'node:assert/strict'
import test from 'node:test'
import { ORS_NASCO_EXPORT_HEADERS } from './export/orsNascoExport.mjs'
import { buildExportCsv, buildExportXlsxBuffer } from './qcExport.mjs'

const result = {
  id: '268-E3-11',
  identity: [
    { key: 'sku', label: 'SKU', value: '268-E3-11' },
    { key: 'listing_id', label: 'ASIN', value: 'B00002N5NE' },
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
    },
    {
      key: 'image',
      label: 'Image',
      sourceValue: 'https://vendor/a.jpg',
      targetValue: 'https://amazon/b.jpg',
      outcome: 'MISMATCH',
      score: 15,
    },
  ],
  sourceRawExtract: { pageUrl: 'https://www.orsnasco.com/product/268-E3-11', rawAttributes: {} },
  targetRawExtract: { listingUrl: 'https://www.amazon.com/dp/B00002N5NE', rawAttributes: {} },
  inputRow: { upc: '999000111222' },
}

test('CSV and xlsx export share ORS NASCO headers', () => {
  const csv = buildExportCsv([result])
  assert.equal(csv.split('\n')[0], ORS_NASCO_EXPORT_HEADERS.join(','))
  assert.ok(csv.includes('B00002N5NE'))
  assert.ok(csv.includes('999000111222'))
})

test('xlsx export is a zip-based Office Open XML workbook', async () => {
  const buffer = await buildExportXlsxBuffer([result])
  assert.ok(Buffer.isBuffer(buffer))
  assert.equal(buffer[0], 0x50)
  assert.equal(buffer[1], 0x4b)
  assert.ok(buffer.length > 1000)
})