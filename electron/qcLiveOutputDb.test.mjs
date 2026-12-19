import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import ExcelJS from 'exceljs'
import { createQcLiveOutputDb } from './qcLiveOutputDb.mjs'
import { streamExportCsvToFile, streamExportXlsxToFile } from './qcExport.mjs'
import { streamCustomExcelToFile } from './export/generateCustomExcel.mjs'

function makeSampleResult(index, verdict = 'PASS', rawPaddingSize = 256) {
  const sku = `SKU-${String(index).padStart(5, '0')}`
  const asin = `B000${String(index).padStart(6, '0')}`
  const padding = 'x'.repeat(rawPaddingSize)
  return {
    id: `${sku}__${index}`,
    identity: [
      { key: 'sku', label: 'SKU', value: sku },
      { key: 'listing_id', label: 'ASIN', value: asin },
      { key: 'brand', label: 'Brand', value: 'DEWALT' },
    ],
    verdict,
    comparisons: [
      { key: 'brand', label: 'Brand', sourceValue: 'DEWALT', targetValue: 'DEWALT', outcome: 'MATCH' },
      { key: 'model', label: 'Model', sourceValue: `M-${index}`, targetValue: `M-${index}`, outcome: 'MATCH' },
      { key: 'pack', label: 'Pack', sourceValue: '1', targetValue: '1', outcome: 'MATCH' },
      { key: 'upc', label: 'UPC', sourceValue: '123456789012', targetValue: '123456789012', outcome: 'MATCH' },
      {
        key: 'title',
        label: 'Title',
        sourceValue: `Widget ${index}`,
        targetValue: verdict === 'FAIL' ? `Wrong ${index}` : `Widget ${index}`,
        outcome: verdict === 'FAIL' ? 'MISMATCH' : 'MATCH',
        score: verdict === 'FAIL' ? 20 : 95,
      },
      {
        key: 'image',
        label: 'Image',
        sourceValue: 'https://example.com/a.jpg',
        targetValue: 'https://example.com/b.jpg',
        outcome: verdict === 'MANUAL_REVIEW' ? 'REVIEW' : 'MATCH',
        score: 88,
      },
    ],
    sourceColumnLabel: 'Vendor',
    targetColumnLabel: 'Amazon',
    sourceRawExtract: {
      source: 'vendor_website',
      sku,
      pageUrl: `https://example.com/${sku}`,
      rawAttributes: { description: padding },
    },
    targetRawExtract: {
      source: 'amazon',
      asin,
      listingUrl: `https://www.amazon.com/dp/${asin}`,
      rawAttributes: { spApi: { payload: padding } },
    },
    inputTokens: 1200,
    outputTokens: 180,
    usageCalls: [{ inputTokens: 1200, outputTokens: 180 }],
  }
}

test('migrates legacy qc-live-output.json once and renames it to .migrated.bak', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-migrate-'))
  const dbPath = path.join(dir, 'qc-live-output.sqlite')
  const legacyPath = path.join(dir, 'qc-live-output.json')

  const legacySnapshot = {
    version: 1,
    completed: [makeSampleResult(1, 'PASS'), makeSampleResult(2, 'FAIL')],
    runSeq: 3,
    currentBatchLabel: 'QC-003',
    startedAt: 1700000000000,
    savedAt: 1700000005000,
  }
  fs.writeFileSync(legacyPath, JSON.stringify(legacySnapshot), 'utf8')

  const db = createQcLiveOutputDb({ dbPath, legacyJsonPath: legacyPath })
  try {
    const stats = db.getStats()
    assert.equal(stats.totalCount, 2)
    assert.equal(stats.counts.pass, 1)
    assert.equal(stats.counts.fail, 1)
    assert.equal(stats.runSeq, 3)
    assert.equal(stats.currentBatchLabel, 'QC-003')
    assert.equal(fs.existsSync(legacyPath), false)
    assert.equal(fs.existsSync(`${legacyPath}.migrated.bak`), true)

    const page = db.getPage({ page: 1, pageSize: 10, order: 'desc' })
    assert.equal(page.totalItems, 2)
    assert.equal(page.items[0].id, 'SKU-00002__2')
    assert.equal(page.items[1].id, 'SKU-00001__1')

    const detail = db.getDetail('SKU-00001__1')
    assert.equal(detail?.id, 'SKU-00001__1')
    assert.equal(detail?.targetRawExtract?.asin, 'B000000001')
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('qc_logs batch insert, category/search pagination, and clear', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-logs-'))
  const dbPath = path.join(dir, 'qc-live-output.sqlite')
  const db = createQcLiveOutputDb({ dbPath })
  try {
    const inserted = db.appendLogs([
      { id: 'l1', at: 1000, category: 'SYSTEM', message: 'Started batch', batchLabel: 'QC-001' },
      { id: 'l2', at: 1001, category: 'SCRAPING', message: 'Scraped SKU-1', detail: 'ok' },
      { id: 'l3', at: 1002, category: 'ERROR', message: 'Timeout SKU-2', detail: 'ETIMEDOUT' },
    ])
    assert.equal(inserted, 3)

    const all = db.getLogsPage({ page: 1, pageSize: 50 })
    assert.equal(all.totalAll, 3)
    assert.equal(all.totalItems, 3)
    assert.equal(all.categoryCounts.ERROR, 1)

    const filtered = db.getLogsPage({ page: 1, pageSize: 50, category: 'ERROR', search: 'etimedout' })
    assert.equal(filtered.totalItems, 1)
    assert.equal(filtered.items[0].id, 'l3')

    db.clearLogs()
    const afterClear = db.getLogsPage({ page: 1, pageSize: 50 })
    assert.equal(afterClear.totalAll, 0)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('20,000-SKU stress test: O(1) queries, compressed detail round-trip, and streaming exports', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-stress-20k-'))
  const dbPath = path.join(dir, 'qc-live-output.sqlite')
  const db = createQcLiveOutputDb({ dbPath })

  try {
    const TOTAL = 20_000
    const verdicts = ['PASS', 'FAIL', 'MANUAL_REVIEW']
    const tInsertStart = performance.now()
    for (let i = 1; i <= TOTAL; i++) {
      const verdict = verdicts[i % 3]
      // ~8 KB raw payload per row -> ~160 MB uncompressed JSON across 20,000 SKUs
      db.appendRow(makeSampleResult(i, verdict, 4096), {
        runSeq: 1,
        currentBatchLabel: 'QC-001',
        startedAt: 1700000000000,
        source: 'Upload',
      })
    }
    const insertMs = performance.now() - tInsertStart

    const tStatsStart = performance.now()
    const stats = db.getStats()
    const statsMs = performance.now() - tStatsStart
    assert.equal(stats.totalCount, TOTAL)
    assert.ok(statsMs < 20, `getStats took ${statsMs.toFixed(2)}ms`)

    const tPageStart = performance.now()
    const page400 = db.getPage({ page: 400, pageSize: 50, order: 'desc' })
    const pageMs = performance.now() - tPageStart
    assert.equal(page400.items.length, 50)
    assert.equal(page400.totalItems, TOTAL)
    assert.ok(pageMs < 50, `getPage(400) took ${pageMs.toFixed(2)}ms`)

    const tDetailStart = performance.now()
    const detail = db.getDetail('SKU-15000__15000')
    const detailMs = performance.now() - tDetailStart
    assert.equal(detail?.id, 'SKU-15000__15000')
    assert.ok(detailMs < 30, `getDetail took ${detailMs.toFixed(2)}ms`)

    // Streaming CSV export of all 20,000 rows
    const csvPath = path.join(dir, 'export_20k.csv')
    const csvRows = await streamExportCsvToFile(csvPath, db.iterateDetails({ filter: 'all', batchSize: 500 }))
    assert.equal(csvRows, TOTAL)
    assert.ok(fs.statSync(csvPath).size > 1_000_000)

    // Streaming standard XLSX export of PASS rows
    const xlsxPath = path.join(dir, 'export_pass.xlsx')
    const passWritten = await streamExportXlsxToFile(
      xlsxPath,
      db.iterateDetails({ filter: 'pass', batchSize: 500 }),
    )
    assert.equal(passWritten, stats.counts.pass)
    const wbCheck = new ExcelJS.Workbook()
    await wbCheck.xlsx.readFile(xlsxPath)
    assert.equal(wbCheck.getWorksheet('QC Export')?.rowCount, stats.counts.pass + 1)

    // Streaming Custom Excel export of FAIL rows with Summary sheet
    const customPath = path.join(dir, 'export_custom_fail.xlsx')
    const customRes = await streamCustomExcelToFile({
      filePath: customPath,
      filter: 'fail',
      columnKeys: ['meta:identifier', 'meta:verdict', 'comparison:brand:vs', 'meta:failReason'],
      includeSummarySheet: true,
      summary: {
        total: stats.counts.fail,
        pass: 0,
        fail: stats.counts.fail,
        manual: 0,
        passPct: '0%',
        failPct: '100%',
        timeTakenLabel: '12.0s',
      },
      db,
    })
    assert.equal(customRes.ok, true)
    assert.equal(customRes.rowCount, stats.counts.fail)
    const customWb = new ExcelJS.Workbook()
    await customWb.xlsx.readFile(customPath)
    assert.equal(customWb.getWorksheet('QC Export')?.rowCount, stats.counts.fail + 1)
    assert.ok(customWb.getWorksheet('Summary'))

    const dbBytes = fs.statSync(dbPath).size
    console.log(
      `[20k stress] insert=${insertMs.toFixed(0)}ms (${(TOTAL / (insertMs / 1000)).toFixed(0)} rows/s) | stats=${statsMs.toFixed(2)}ms | page400=${pageMs.toFixed(2)}ms | detail=${detailMs.toFixed(2)}ms | sqlite=${(dbBytes / (1024 * 1024)).toFixed(1)}MB`,
    )
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('FAIL reason prioritizes MISMATCH fields before REVIEW brand and summarizes multi-field fails', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-reason-'))
  const dbPath = path.join(dir, 'qc-live-output.sqlite')
  const db = createQcLiveOutputDb({ dbPath })
  try {
    const singleMismatch = db.appendRow({
      id: 'R1',
      identity: [{ key: 'sku', label: 'SKU', value: 'S1' }],
      verdict: 'FAIL',
      comparisons: [
        { key: 'brand', label: 'Brand Name', sourceValue: '', targetValue: 'Bosch', outcome: 'REVIEW', reason: 'missing brand name' },
        { key: 'pack', label: 'Pack Size', sourceValue: '1', targetValue: '5', outcome: 'MISMATCH' },
      ],
    })
    assert.equal(singleMismatch.summary.reason, 'FAIL: Pack Size Mismatch')

    const multiMismatch = db.appendRow({
      id: 'R2',
      identity: [{ key: 'sku', label: 'SKU', value: 'S2' }],
      verdict: 'FAIL',
      comparisons: [
        { key: 'brand', label: 'Brand Name', sourceValue: '', targetValue: 'Bosch', outcome: 'REVIEW', reason: 'missing brand name' },
        { key: 'pack', label: 'Pack Size', sourceValue: '1', targetValue: '5', outcome: 'MISMATCH' },
        { key: 'image', label: 'Image', sourceValue: 'a', targetValue: 'b', outcome: 'MISMATCH', score: 45 },
      ],
    })
    assert.equal(multiMismatch.summary.reason, 'FAIL: Pack Size, Image')
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
