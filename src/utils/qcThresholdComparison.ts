import type { BrandAliasPair } from '../types/brandAlias'
import type { AppSettings, QcThresholdSettings } from '../types/settings'
import type { QcComparisonField, QcResult, QcVerdict } from '../types/qc'
import { compareBrandNames } from './brandCompanyMatch'
import { compareModelNumbers } from './modelCompare'

export type QcComparisonOptions = {
  brandCompanyTable?: readonly BrandAliasPair[]
  brandAliases?: readonly BrandAliasPair[]
  vendorTitle?: string
  amazonTitle?: string
  vendorBrand?: string
  amazonBrand?: string
  titleScore?: number
  imageScore?: number
}

export type QcCompareOutcome = 'MATCH' | 'MISMATCH' | 'REVIEW'

/** Map a 1–100 similarity score onto MATCH / MISMATCH (or REVIEW if non-numeric) using Settings thresholds. */
export function outcomeFromSimilarityScore(score: number, thresholdPercent: number): QcCompareOutcome {
  const n = Number(score)
  const threshold = Number(thresholdPercent)
  if (!Number.isFinite(n) || !Number.isFinite(threshold)) return 'REVIEW'
  return n >= threshold ? 'MATCH' : 'MISMATCH'
}

/** Fixed price tolerance in QC comparisons (not exposed in Settings). */
const DEFAULT_PRICE_VARIANCE_PERCENT = 15

export function normalizeLoose(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function tokenSet(value: string): string[] {
  return normalizeLoose(value).split(' ').filter(Boolean)
}

/** 0–100 similarity based on shared tokens vs the longer token list. */
export function titleSimilarityPercent(source: string, target: string): number {
  const a = tokenSet(source)
  const b = tokenSet(target)
  if (a.length === 0 && b.length === 0) return 100
  if (a.length === 0 || b.length === 0) return 0
  const setB = new Set(b)
  const matches = a.filter((w) => setB.has(w)).length
  return Math.round((matches / Math.max(a.length, b.length)) * 100)
}

function isBlank(value: string): boolean {
  const v = String(value ?? '').trim()
  return v === '' || v === '—' || v === '---' || v.toLowerCase() === 'n/a'
}

function picsumSeed(url: string): string {
  const match = url.match(/\/seed\/([^/]+)\//)
  return match ? decodeURIComponent(match[1]) : url
}

/** Demo-friendly image similarity from URL seeds (0–100). */
export function imageSimilarityPercent(sourceUrl: string, targetUrl: string): number {
  if (!sourceUrl || !targetUrl) return 0
  if (sourceUrl === targetUrl) return 100
  return titleSimilarityPercent(picsumSeed(sourceUrl), picsumSeed(targetUrl))
}

/** Absolute percent difference between two prices (0–100+). */
export function priceVariancePercent(source: string, target: string): number {
  const parse = (value: string) => {
    const n = Number.parseFloat(value.replace(/[^0-9.-]+/g, ''))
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

export function exactCompareOutcome(source: string, target: string): QcCompareOutcome {
  if (!source || source === '—' || !target || target === '—') return 'REVIEW'
  return normalizeLoose(source) === normalizeLoose(target) ? 'MATCH' : 'MISMATCH'
}

/** Strip leading zeros for UPC compare only — does not alter displayed/stored values. */
export function normalizeUpcForCompare(value: string): string {
  const raw = String(value ?? '').trim()
  if (!raw || raw === '—') return ''
  const stripped = raw.replace(/^0+/, '')
  return stripped === '' ? '0' : stripped
}

export function upcCompareOutcome(source: string, target: string): QcCompareOutcome {
  if (!source || source === '—' || !target || target === '—') return 'REVIEW'
  return normalizeUpcForCompare(source) === normalizeUpcForCompare(target) ? 'MATCH' : 'MISMATCH'
}

export function comparisonOutcomeForKey(
  key: string,
  sourceValue: string,
  targetValue: string,
  thresholds: QcThresholdSettings,
  options?: QcComparisonOptions,
): QcCompareOutcome {
  switch (key) {
    case 'title': {
      const sim =
        typeof options?.titleScore === 'number'
          ? options.titleScore
          : titleSimilarityPercent(sourceValue, targetValue)
      return outcomeFromSimilarityScore(sim, thresholds.titleSimilarityPercent)
    }
    case 'image': {
      if (isBlank(sourceValue) || isBlank(targetValue)) return 'MISMATCH'
      const sim =
        typeof options?.imageScore === 'number'
          ? options.imageScore
          : imageSimilarityPercent(sourceValue, targetValue)
      return outcomeFromSimilarityScore(sim, thresholds.imageSimilarityPercent)
    }
    case 'model':
      return compareModelNumbers(
        sourceValue,
        targetValue,
        options?.vendorTitle,
        options?.amazonBrand,
        {
          amazonTitle: options?.amazonTitle,
          vendorBrand: options?.vendorBrand,
        },
      ).outcome
    case 'price': {
      const variance = priceVariancePercent(sourceValue, targetValue)
      if (variance <= DEFAULT_PRICE_VARIANCE_PERCENT) return 'MATCH'
      if (variance <= DEFAULT_PRICE_VARIANCE_PERCENT + 10) return 'REVIEW'
      return 'MISMATCH'
    }
    case 'brand': {
      const table = options?.brandCompanyTable ?? options?.brandAliases ?? []
      return compareBrandNames(sourceValue, targetValue, table).outcome
    }
    case 'upc':
      return upcCompareOutcome(sourceValue, targetValue)
    default:
      return exactCompareOutcome(sourceValue, targetValue)
  }
}

export function deriveVerdictFromComparisons(
  comparisons: QcComparisonField[],
  thresholds: QcThresholdSettings,
  options?: QcComparisonOptions,
): QcVerdict {
  const titleField = comparisons.find((field) => field.key === 'title')
  const imageField = comparisons.find((field) => field.key === 'image')
  const brandField = comparisons.find((field) => field.key === 'brand')
  const compareOptions: QcComparisonOptions = {
    ...options,
    vendorTitle: options?.vendorTitle ?? titleField?.sourceValue,
    amazonTitle: options?.amazonTitle ?? titleField?.targetValue,
    vendorBrand: options?.vendorBrand ?? brandField?.sourceValue,
    amazonBrand: options?.amazonBrand ?? brandField?.targetValue,
    titleScore: options?.titleScore ?? titleField?.score,
    imageScore: options?.imageScore ?? imageField?.score,
  }
  let hasMismatch = false
  let hasReview = false
  for (const field of comparisons) {
    const outcome = comparisonOutcomeForKey(
      field.key,
      field.sourceValue,
      field.targetValue,
      thresholds,
      compareOptions,
    )
    if (outcome === 'MISMATCH') hasMismatch = true
    if (outcome === 'REVIEW') hasReview = true
  }
  if (hasMismatch) return 'FAIL'
  if (hasReview) return 'MANUAL_REVIEW'
  return 'PASS'
}

/** Apply shared QC thresholds to a finished result (batch demo / live QC). */
export function applyQcThresholdsToResult(
  result: QcResult,
  thresholds: Pick<AppSettings, keyof QcThresholdSettings>,
  options?: QcComparisonOptions,
): QcResult {
  const verdict = deriveVerdictFromComparisons(result.comparisons, thresholds, options)
  if (verdict === result.verdict) return result
  return { ...result, verdict }
}
