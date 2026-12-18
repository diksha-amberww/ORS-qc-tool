import { compareBrandNames } from './brandCompare.mjs'
import { compareModelNumbers } from './modelCompare.mjs'

const DEFAULT_PRICE_VARIANCE_PERCENT = 15

function normalizeLoose(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function tokenSet(value) {
  return normalizeLoose(value).split(' ').filter(Boolean)
}

function titleSimilarityPercent(source, target) {
  const a = tokenSet(source)
  const b = tokenSet(target)
  if (a.length === 0 && b.length === 0) return 100
  if (a.length === 0 || b.length === 0) return 0
  const setB = new Set(b)
  const matches = a.filter((w) => setB.has(w)).length
  return Math.round((matches / Math.max(a.length, b.length)) * 100)
}

function picsumSeed(url) {
  const match = String(url).match(/\/seed\/([^/]+)\//)
  return match ? decodeURIComponent(match[1]) : url
}

function imageSimilarityPercent(sourceUrl, targetUrl) {
  if (!sourceUrl || !targetUrl) return 0
  if (sourceUrl === targetUrl) return 100
  return titleSimilarityPercent(picsumSeed(sourceUrl), picsumSeed(targetUrl))
}

function priceVariancePercent(source, target) {
  const parse = (value) => {
    const n = Number.parseFloat(String(value).replace(/[^0-9.-]+/g, ''))
    return Number.isFinite(n) ? n : null
  }
  const s = parse(source)
  const t = parse(target)
  if (s === null || t === null) return 100
  if (s === 0 && t === 0) return 0
  const base = Math.max(Math.abs(s), Math.abs(t))
  if (base === 0) return 0
  return Math.round((Math.abs(s - t) / base) * 100)
}

function exactCompareOutcome(source, target) {
  if (!source || source === '—' || !target || target === '—') return 'REVIEW'
  return normalizeLoose(source) === normalizeLoose(target) ? 'MATCH' : 'MISMATCH'
}

/** Strip leading zeros for UPC compare only — does not alter displayed/stored values. */
function normalizeUpcForCompare(value) {
  const raw = String(value ?? '').trim()
  if (!raw || raw === '—') return ''
  const stripped = raw.replace(/^0+/, '')
  return stripped === '' ? '0' : stripped
}

function upcCompareOutcome(source, target) {
  if (!source || source === '—' || !target || target === '—') return 'REVIEW'
  return normalizeUpcForCompare(source) === normalizeUpcForCompare(target) ? 'MATCH' : 'MISMATCH'
}

function comparisonOutcomeForKey(key, sourceValue, targetValue, thresholds, brandCompanyTable, extras = {}) {
  switch (key) {
    case 'title': {
      const sim = titleSimilarityPercent(sourceValue, targetValue)
      if (sim >= thresholds.titleSimilarityPercent) return 'MATCH'
      if (sim >= Math.round(thresholds.titleSimilarityPercent * 0.65)) return 'REVIEW'
      return 'MISMATCH'
    }
    case 'image': {
      if (isBlank(sourceValue) || isBlank(targetValue)) return 'MISMATCH'
      const sim = imageSimilarityPercent(sourceValue, targetValue)
      if (sim >= thresholds.imageSimilarityPercent) return 'MATCH'
      if (sim >= Math.round(thresholds.imageSimilarityPercent * 0.65)) return 'REVIEW'
      return 'MISMATCH'
    }
    case 'model':
      return compareModelNumbers(
        sourceValue,
        targetValue,
        extras.vendorTitle,
        extras.amazonBrand,
      ).outcome
    case 'price': {
      const variance = priceVariancePercent(sourceValue, targetValue)
      if (variance <= DEFAULT_PRICE_VARIANCE_PERCENT) return 'MATCH'
      if (variance <= DEFAULT_PRICE_VARIANCE_PERCENT + 10) return 'REVIEW'
      return 'MISMATCH'
    }
    case 'brand':
      return compareBrandNames(sourceValue, targetValue, brandCompanyTable).outcome
    case 'upc':
      return upcCompareOutcome(sourceValue, targetValue)
    default:
      return exactCompareOutcome(sourceValue, targetValue)
  }
}

function deriveVerdict(comparisons) {
  if (comparisons.some((c) => c.outcome === 'REVIEW')) return 'MANUAL_REVIEW'
  if (comparisons.some((c) => c.outcome === 'MISMATCH')) return 'FAIL'
  return 'PASS'
}

function isBlank(value) {
  const v = String(value ?? '').trim()
  return v === '' || v === '—' || v === '---' || v.toLowerCase() === 'n/a'
}

function requiredFieldOutcome(key, sourceValue, targetValue, thresholds, brandCompanyTable, extras = {}) {
  if (key === 'brand') {
    return compareBrandNames(sourceValue, targetValue, brandCompanyTable).outcome
  }
  if (key === 'model') {
    return compareModelNumbers(
      sourceValue,
      targetValue,
      extras.vendorTitle,
      extras.amazonBrand,
    ).outcome
  }
  if (isBlank(sourceValue) || isBlank(targetValue)) return 'MISMATCH'
  const outcome = comparisonOutcomeForKey(
    key,
    sourceValue,
    targetValue,
    thresholds,
    brandCompanyTable,
    extras,
  )
  return outcome === 'MATCH' ? 'MATCH' : 'MISMATCH'
}

function pickRow(row, ...keys) {
  for (const key of keys) {
    const v = row[key]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return ''
}

/**
 * @param {import('../vendor/vendorScrapeTypes.mjs').VendorListingExtract} vendorExtract
 * @param {object} amazonExtract
 * @param {Record<string, string>} row
 * @param {object} thresholds
 * @param {Array<{ brand: string, company: string, parentCompany: string }>} brandCompanyTable
 */
export function compareListings(vendorExtract, amazonExtract, row, thresholds, brandCompanyTable = []) {
  const fields = [
    ['title', 'Title', vendorExtract.title, amazonExtract.title],
    ['brand', 'Brand Name', vendorExtract.brand, amazonExtract.brand],
    ['model', 'Model Number', vendorExtract.modelNumber, amazonExtract.modelNumber],
    ['pack', 'Pack Size', vendorExtract.packSize, amazonExtract.packSize],
    ['upc', 'UPC', vendorExtract.upc, amazonExtract.upc],
    ['image', 'Image', vendorExtract.imageUrl, amazonExtract.imageUrl],
  ]

  const extras = {
    vendorTitle: vendorExtract.title,
    amazonBrand: amazonExtract.brand,
  }

  const comparisons = fields.map(([key, label, sourceValue, targetValue]) => {
    const brandResult =
      key === 'brand' ? compareBrandNames(sourceValue, targetValue, brandCompanyTable) : null
    const modelResult =
      key === 'model'
        ? compareModelNumbers(sourceValue, targetValue, extras.vendorTitle, extras.amazonBrand)
        : null
    const missingImage = key === 'image' && (isBlank(sourceValue) || isBlank(targetValue))
    return {
      key,
      label,
      sourceValue: String(sourceValue ?? ''),
      targetValue: String(targetValue ?? ''),
      outcome:
        key === 'pack' && isBlank(sourceValue)
          ? 'REVIEW'
          : brandResult
            ? brandResult.outcome
            : modelResult
              ? modelResult.outcome
              : requiredFieldOutcome(
                  key,
                  sourceValue,
                  targetValue,
                  thresholds,
                  brandCompanyTable,
                  extras,
                ),
      reason: brandResult?.reason ?? modelResult?.reason ?? (missingImage ? 'missing image' : undefined),
    }
  })

  const sku = vendorExtract.sku || pickRow(row, 'part_sku', 'sku') || 'SKU-UNKNOWN'
  const asin = amazonExtract.asin || pickRow(row, 'asin')
  const brand = vendorExtract.brand || pickRow(row, 'brand')

  const identity = [
    { key: 'sku', label: 'SKU', value: sku },
    { key: 'listing_id', label: 'ASIN', value: asin },
    { key: 'brand', label: 'Brand', value: brand },
  ]

  const inputTokens = 380 + (sku.length % 7) * 18
  const outputTokens = 10 + (asin.length % 5) * 2

  return {
    identity,
    verdict: deriveVerdict(comparisons),
    comparisons,
    asinExtract: amazonExtract,
    vendorExtract,
    inputTokens,
    outputTokens,
  }
}
