import assert from 'node:assert/strict'
import test from 'node:test'
import type { QcResult } from '../types/qc.ts'
import { researchFieldsFromResult, summarizeResearchSides } from './qcResearchSummary.ts'

test('404 miss summary reports vendor missing and Amazon extracted', () => {
  const result: QcResult = {
    id: '305-874751-1003',
    identity: [
      { key: 'sku', label: 'SKU', value: '305-874751-1003' },
      { key: 'listing_id', label: 'ASIN', value: 'B00002N67R' },
    ],
    verdict: 'MANUAL_REVIEW',
    comparisons: [
      {
        key: 'error',
        label: 'QC error',
        sourceValue: '—',
        targetValue: 'Product page https://www.orsnasco.com/product/305-874751-1003 returned HTTP 404.',
        outcome: 'REVIEW',
      },
      {
        key: 'title',
        label: 'Title',
        sourceValue: '—',
        targetValue: 'Amazon title',
        outcome: 'REVIEW',
      },
      {
        key: 'brand',
        label: 'Brand Name',
        sourceValue: '—',
        targetValue: 'Marshalltown',
        outcome: 'REVIEW',
      },
    ],
    sourceRawExtract: {
      source: 'vendor_website',
      sku: '305-874751-1003',
      title: '',
      brand: '',
      rawAttributes: { listingFound: false, scrapeError: 'HTTP 404' },
    },
    targetRawExtract: {
      source: 'amazon',
      asin: 'B00002N67R',
      title: 'Amazon title',
      brand: 'Marshalltown',
      modelNumber: '145',
      packSize: '1',
      upc: '123',
      imageUrl: 'https://example.com/a.jpg',
    },
  }

  const fields = researchFieldsFromResult(result)
  assert.equal(fields.find((field) => field.key === 'title')?.vendorExtracted, false)
  assert.equal(fields.find((field) => field.key === 'title')?.amazonExtracted, true)
  const summary = summarizeResearchSides(result)
  assert.match(summary.headline, /HTTP 404/)
  assert.match(summary.vendor.summary, /not found/i)
  assert.match(summary.amazon.summary, /Amazon listing found/)
})
