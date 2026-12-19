import { compareBrandNames } from './brandCompare.mjs'
import { compareModelNumbers } from './modelCompare.mjs'
import { outcomeFromSimilarityScore } from './similarityOutcome.mjs'

const DEFAULT_PRICE_VARIANCE_PERCENT = 15

function extractAmazonAltModels(amazonExtract) {
  const attrs = amazonExtract?.rawAttributes
  const out = []
  const seen = new Set()
  const add = (val) => {
    if (typeof val !== 'string') return
    const t = val.trim()
    if (!t || seen.has(t)) return
    seen.add(t)
    out.push(t)
  }
  if (Array.isArray(attrs?.altModelNumbers)) {
    for (const v of attrs.altModelNumbers) add(v)
  }
  const spAttrs = attrs?.spApi?.attributes
  if (spAttrs && typeof spAttrs === 'object') {
    for (const key of ['model_number', 'part_number', 'manufacturer_part_number', 'model_name']) {
      const node = spAttrs[key]
      if (Array.isArray(node) && node[0]?.value != null) add(String(node[0].value))
      else if (typeof node === 'string') add(node)
    }
  }
  return out
}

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

function packCompareOutcome(source, target) {
  if (isBlank(source) || isBlank(target)) return 'MISMATCH'
  const sNum = Number(String(source).replace(/,/g, '').trim())
  const tNum = Number(String(target).replace(/,/g, '').trim())
  if (Number.isFinite(sNum) && Number.isFinite(tNum) && sNum > 0 && tNum > 0) {
    return sNum === tNum ? 'MATCH' : 'MISMATCH'
  }
  return normalizeLoose(source) === normalizeLoose(target) ? 'MATCH' : 'MISMATCH'
}

function comparisonOutcomeForKey(key, sourceValue, targetValue, thresholds, brandCompanyTable, extras = {}) {
  switch (key) {
    case 'title': {
      const sim = titleSimilarityPercent(sourceValue, targetValue)
      return outcomeFromSimilarityScore(sim, thresholds.titleSimilarityPercent)
    }
    case 'image': {
      if (isBlank(sourceValue) || isBlank(targetValue)) return 'MISMATCH'
      const sim = imageSimilarityPercent(sourceValue, targetValue)
      return outcomeFromSimilarityScore(sim, thresholds.imageSimilarityPercent)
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
    case 'pack':
      return packCompareOutcome(sourceValue, targetValue)
    case 'upc':
      return upcCompareOutcome(sourceValue, targetValue)
    default:
      return exactCompareOutcome(sourceValue, targetValue)
  }
}

function deriveVerdict(comparisons) {
  if (comparisons.some((c) => c.outcome === 'MISMATCH')) return 'FAIL'
  if (comparisons.some((c) => c.outcome === 'REVIEW')) return 'MANUAL_REVIEW'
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

function claudeFieldFromResult(claudeResult, threshold, fallbackReason, { defaultReason } = {}) {
  const inputTokens = Number(claudeResult?.inputTokens) || 0
  const outputTokens = Number(claudeResult?.outputTokens) || 0
  if (claudeResult && typeof claudeResult.score === 'number' && !claudeResult.error) {
    const reason =
      typeof claudeResult.reason === 'string' && claudeResult.reason.trim()
        ? claudeResult.reason.trim()
        : defaultReason || undefined
    return {
      outcome: outcomeFromSimilarityScore(claudeResult.score, threshold),
      score: claudeResult.score,
      ...(reason ? { reason } : {}),
      inputTokens,
      outputTokens,
    }
  }
  return {
    outcome: 'REVIEW',
    reason: claudeResult?.error || fallbackReason,
    inputTokens,
    outputTokens,
  }
}

async function defaultCompareTitles(vendorTitle, amazonTitle) {
  const { compareTitlesWithClaude } = await import('./claudeHaikuClient.mjs')
  return compareTitlesWithClaude(vendorTitle, amazonTitle)
}

async function defaultCompareImages(vendorImageUrl, amazonImageUrl) {
  const { compareImagesWithClaude } = await import('./claudeHaikuClient.mjs')
  return compareImagesWithClaude(vendorImageUrl, amazonImageUrl)
}

/**
 * @param {import('../vendor/vendorScrapeTypes.mjs').VendorListingExtract} vendorExtract
 * @param {object} amazonExtract
 * @param {Record<string, string>} row
 * @param {object} thresholds
 * @param {Array<{ brand: string, company: string, parentCompany: string }>} brandCompanyTable
 * @param {{ compareTitles?: Function, compareImages?: Function }} [claudeCompare]
 * @param {{ emit?: (input: import('./qcLogEmitter.mjs').QcPipelineLogInput) => void, batchLabel?: string }} [pipelineLog]
 */
export async function compareListings(
  vendorExtract,
  amazonExtract,
  row,
  thresholds,
  brandCompanyTable = [],
  claudeCompare = {},
  pipelineLog = {},
) {
  const extras = {
    vendorTitle: vendorExtract.title,
    amazonBrand: amazonExtract.brand,
    amazonTitle: amazonExtract.title,
    vendorBrand: vendorExtract.brand,
    amazonAltModels: extractAmazonAltModels(amazonExtract),
  }

  const compareTitles = claudeCompare.compareTitles ?? defaultCompareTitles
  const compareImages = claudeCompare.compareImages ?? defaultCompareImages

  const brandResult = compareBrandNames(vendorExtract.brand, amazonExtract.brand, brandCompanyTable)
  const modelResult = compareModelNumbers(
    vendorExtract.modelNumber,
    amazonExtract.modelNumber,
    extras.vendorTitle,
    extras.amazonBrand,
    extras,
  )

  const packSource = String(vendorExtract.packSize ?? '')
  const packTarget = String(amazonExtract.packSize ?? '')
  const packOutcome = isBlank(packSource)
    ? 'REVIEW'
    : requiredFieldOutcome('pack', packSource, packTarget, thresholds, brandCompanyTable, extras)

  const upcSource = String(vendorExtract.upc ?? '')
  const upcTarget = String(amazonExtract.upc ?? '')
  const upcOutcome = requiredFieldOutcome(
    'upc',
    upcSource,
    upcTarget,
    thresholds,
    brandCompanyTable,
    extras,
  )

  const titleSource = String(vendorExtract.title ?? '')
  const titleTarget = String(amazonExtract.title ?? '')
  const imageSource = String(vendorExtract.imageUrl ?? '')
  const imageTarget = String(amazonExtract.imageUrl ?? '')
  const missingImage = isBlank(imageSource) || isBlank(imageTarget)

  const sku = vendorExtract.sku || pickRow(row, 'part_sku', 'sku') || 'SKU-UNKNOWN'
  const emit = pipelineLog.emit
  const batchLabel = pipelineLog.batchLabel

  function logClaudeResult(kind, result) {
    const inTok = Number(result?.inputTokens) || 0
    const outTok = Number(result?.outputTokens) || 0
    const tokenDetail = `${inTok} in / ${outTok} out`
    if (result?.error) {
      emit?.({
        category: 'WARNING',
        message: `Claude ${kind} comparison failed for ${sku}`,
        detail: `${result.error} · ${tokenDetail}`,
        batchLabel,
      })
      return
    }
    const parts = [
      result?.score != null ? `score ${result.score}%` : null,
      result?.reason,
      tokenDetail,
    ].filter(Boolean)
    emit?.({
      category: 'AI',
      message: `Claude ${kind} comparison finished for ${sku}`,
      detail: parts.join(' · '),
      batchLabel,
    })
  }

  async function runTitleClaude() {
    emit?.({
      category: 'AI',
      message: `Claude title comparison started for ${sku}`,
      batchLabel,
    })
    const result = await compareTitles(titleSource, titleTarget)
    logClaudeResult('title', result)
    return result
  }

  async function runImageClaude() {
    if (missingImage) {
      emit?.({
        category: 'WARNING',
        message: `Claude image comparison skipped for ${sku}`,
        detail: 'missing vendor or Amazon image URL',
        batchLabel,
      })
      return null
    }
    emit?.({
      category: 'AI',
      message: `Claude image comparison started for ${sku}`,
      batchLabel,
    })
    const result = await compareImages(imageSource, imageTarget)
    logClaudeResult('image', result)
    return result
  }

  const [titleClaude, imageClaude] = await Promise.all([runTitleClaude(), runImageClaude()])

  const titleField = claudeFieldFromResult(
    titleClaude,
    thresholds.titleSimilarityPercent,
    'Claude API unavailable',
    { defaultReason: 'Claude comparison' },
  )
  const imageField = missingImage
    ? { outcome: 'MISMATCH', reason: 'missing image', inputTokens: 0, outputTokens: 0 }
    : claudeFieldFromResult(imageClaude, thresholds.imageSimilarityPercent, 'Claude API unavailable')

  const comparisons = [
    {
      key: 'title',
      label: 'Title',
      sourceValue: titleSource,
      targetValue: titleTarget,
      outcome: titleField.outcome,
      ...(titleField.reason ? { reason: titleField.reason } : {}),
      ...(titleField.score != null ? { score: titleField.score } : {}),
    },
    {
      key: 'brand',
      label: 'Brand Name',
      sourceValue: String(vendorExtract.brand ?? ''),
      targetValue: String(amazonExtract.brand ?? ''),
      outcome: brandResult.outcome,
      reason: brandResult.reason,
    },
    {
      key: 'model',
      label: 'Model Number',
      sourceValue: String(vendorExtract.modelNumber ?? ''),
      targetValue: String(amazonExtract.modelNumber ?? ''),
      outcome: modelResult.outcome,
      reason: modelResult.reason,
    },
    {
      key: 'pack',
      label: 'Pack Size',
      sourceValue: packSource,
      targetValue: packTarget,
      outcome: packOutcome,
    },
    {
      key: 'upc',
      label: 'UPC',
      sourceValue: upcSource,
      targetValue: upcTarget,
      outcome: upcOutcome,
    },
    {
      key: 'image',
      label: 'Image',
      sourceValue: imageSource,
      targetValue: imageTarget,
      outcome: imageField.outcome,
      ...(imageField.reason ? { reason: imageField.reason } : {}),
      ...(imageField.score != null ? { score: imageField.score } : {}),
    },
  ]

  const asin = amazonExtract.asin || pickRow(row, 'asin')
  const brand = vendorExtract.brand || pickRow(row, 'brand')

  const identity = [
    { key: 'sku', label: 'SKU', value: sku },
    { key: 'listing_id', label: 'ASIN', value: asin },
    { key: 'brand', label: 'Brand', value: brand },
  ]

  return {
    identity,
    verdict: deriveVerdict(comparisons),
    comparisons,
    asinExtract: amazonExtract,
    vendorExtract,
    inputTokens: titleField.inputTokens + imageField.inputTokens,
    outputTokens: titleField.outputTokens + imageField.outputTokens,
    usageCalls: [
      { inputTokens: titleField.inputTokens, outputTokens: titleField.outputTokens },
      { inputTokens: imageField.inputTokens, outputTokens: imageField.outputTokens },
    ],
  }
}
