import { fetchAmazonListingByAsin } from '../amazon/fetchAmazonListingByAsin.mjs'
import { templateScrapeFailureFromRow } from '../errorEngineScrape.mjs'
import { getVendorScraper } from '../vendor/scrapeRegistry.mjs'
import { loadBrandAliasPairs } from '../brandAliasStore.mjs'
import { getBatchRow } from '../qcBatchStore.mjs'
import { compareListings } from './listingCompare.mjs'
import { vendorScrapeFailurePayload } from './researchMissResult.mjs'

const DEFAULT_THRESHOLDS = {
  titleSimilarityPercent: 70,
  imageSimilarityPercent: 70,
}

function clampSimilarityThreshold(value, fallback) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(100, Math.max(5, Math.round(n)))
}

function pickAsin(row) {
  const asin = row?.asin
  if (typeof asin === 'string' && asin.trim()) return asin.trim().toUpperCase()
  return ''
}

function pickSku(row) {
  const sku = row?.part_sku ?? row?.sku
  return typeof sku === 'string' && sku.trim() ? sku.trim() : 'SKU-UNKNOWN'
}

/**
 * @param {object} payload
 * @param {{ emit?: (input: import('./qcLogEmitter.mjs').QcPipelineLogInput) => void }} [options]
 */
export async function processQcRow(payload, options = {}) {
  const emit = options.emit
  const row =
    payload?.row && typeof payload.row === 'object'
      ? payload.row
      : typeof payload?.sessionId === 'string' && typeof payload?.rowIndex === 'number'
        ? getBatchRow(payload.sessionId, payload.rowIndex)
        : null
  if (!row || typeof row !== 'object') {
    return { ok: false, phase: 'compare', error: 'Invalid row payload.' }
  }

  const batchLabel = typeof payload.batchLabel === 'string' ? payload.batchLabel : undefined
  const sku = pickSku(row)
  const asin = pickAsin(row)

  emit?.({
    category: 'QC',
    message: `QC row started — ${sku}`,
    detail: asin ? `ASIN ${asin}` : undefined,
    batchLabel,
  })

  if (!asin) {
    emit?.({
      category: 'ERROR',
      message: `Amazon catalog load skipped — ${sku}`,
      detail: 'Row is missing a valid ASIN',
      batchLabel,
    })
    return { ok: false, phase: 'amazon', error: 'Row is missing a valid ASIN.' }
  }

  const amazonResult = await fetchAmazonListingByAsin(asin, { emit, batchLabel, sku })
  if (!amazonResult.ok) {
    return {
      ok: false,
      phase: 'amazon',
      error: amazonResult.error,
      kind: amazonResult.kind,
    }
  }

  const templateErr = templateScrapeFailureFromRow(row)
  if (templateErr) {
    return vendorScrapeFailurePayload(
      row,
      templateErr.message,
      templateErr.kind,
      amazonResult.extract,
    )
  }

  const vendorId = typeof payload.vendorId === 'string' ? payload.vendorId : 'template'
  const scraper = getVendorScraper(vendorId)
  const vendorResult = await scraper({
    row,
    rowIndex: typeof payload.rowIndex === 'number' ? payload.rowIndex : 0,
    headless: payload.headless !== false,
    batchLabel: payload.batchLabel,
    emit,
  })

  if (!vendorResult.ok) {
    return vendorScrapeFailurePayload(
      row,
      vendorResult.error,
      vendorResult.kind,
      amazonResult.extract,
    )
  }

  const settings = payload.settings && typeof payload.settings === 'object' ? payload.settings : {}
  const thresholds = {
    titleSimilarityPercent: clampSimilarityThreshold(
      settings.titleSimilarityPercent,
      DEFAULT_THRESHOLDS.titleSimilarityPercent,
    ),
    imageSimilarityPercent: clampSimilarityThreshold(
      settings.imageSimilarityPercent,
      DEFAULT_THRESHOLDS.imageSimilarityPercent,
    ),
  }
  let brandCompanyTable = Array.isArray(payload.brandCompanyTable)
    ? payload.brandCompanyTable
    : Array.isArray(payload.brandAliases)
      ? payload.brandAliases
      : []
  if (brandCompanyTable.length === 0) {
    brandCompanyTable = await loadBrandAliasPairs()
  }

  emit?.({
    category: 'QC',
    message: `Listing comparison started — ${sku}`,
    batchLabel,
  })

  try {
    const result = await compareListings(
      vendorResult.extract,
      amazonResult.extract,
      row,
      thresholds,
      brandCompanyTable,
      {},
      { emit, batchLabel },
    )
    return { ok: true, result }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Listing comparison failed.'
    emit?.({
      category: 'ERROR',
      message: `Listing comparison failed — ${sku}`,
      detail: message,
      batchLabel,
    })
    return { ok: false, phase: 'compare', error: message }
  }
}