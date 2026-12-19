import type { BrandAliasPair } from '../types/brandAlias'
import type { QcResult } from '../types/qc'
import type { QcThresholdSettings } from '../types/settings'
import { comparisonOutcomeForKey, type QcCompareOutcome } from './qcThresholdComparison'

export type LiveCompareResult = 'YES' | 'NO' | '—'

const COMPARISON_RESULT_COLUMNS: { key: string; header: string }[] = [
  { key: 'brand', header: 'Brand result' },
  { key: 'model', header: 'Model number result' },
  { key: 'pack', header: 'Pack size result' },
  { key: 'upc', header: 'UPC result' },
  { key: 'title', header: 'Title result' },
  { key: 'image', header: 'Image result' },
]

export function liveOutputComparisonColumns() {
  return COMPARISON_RESULT_COLUMNS
}

function identityValue(result: QcResult, ...keys: string[]): string {
  for (const key of keys) {
    const field = result.identity.find((f) => f.key === key)
    if (field?.value?.trim()) return field.value.trim()
  }
  return '—'
}

export function liveOutputSku(result: QcResult): string {
  return identityValue(result, 'sku', 'part_sku', 'vendor_sku') || result.id || '—'
}

export function liveOutputAsin(result: QcResult): string {
  return identityValue(result, 'listing_id', 'asin')
}

export function liveOutputBrand(result: QcResult): string {
  return identityValue(result, 'brand', 'line')
}

/** Batch runs originate on Upload; per-row source is not stored yet. */
export function liveOutputSource(_result: QcResult): string {
  return 'Upload'
}

function compareOutcome(
  result: QcResult,
  comparisonKey: string,
  thresholds: QcThresholdSettings,
  brandCompanyTable: readonly BrandAliasPair[],
): QcCompareOutcome | null {
  const field = result.comparisons.find((c) => c.key === comparisonKey)
  if (!field) return null
  if (field.outcome) return field.outcome
  return comparisonOutcomeForKey(
    field.key,
    field.sourceValue,
    field.targetValue,
    thresholds,
    { brandCompanyTable, brandAliases: brandCompanyTable },
  )
}

export function liveOutputCompareYesNo(
  result: QcResult,
  comparisonKey: string,
  thresholds: QcThresholdSettings,
  brandCompanyTable: readonly BrandAliasPair[],
): LiveCompareResult {
  const outcome = compareOutcome(result, comparisonKey, thresholds, brandCompanyTable)
  if (outcome === 'MATCH') return 'YES'
  if (outcome === 'MISMATCH') return 'NO'
  if (outcome === 'REVIEW') return '—'
  return '—'
}

export function liveOutputReason(
  result: QcResult,
  thresholds: QcThresholdSettings,
  brandCompanyTable: readonly BrandAliasPair[],
): string {
  const errorField = result.comparisons.find((c) => c.key === 'error')
  if (errorField?.targetValue?.trim()) {
    return errorField.targetValue.trim()
  }

  if (result.verdict === 'PASS') return '—'

  const mismatches: typeof result.comparisons = []
  const reviews: typeof result.comparisons = []
  for (const field of result.comparisons) {
    if (field.key === 'error') continue
    const outcome =
      field.outcome ??
      comparisonOutcomeForKey(
        field.key,
        field.sourceValue,
        field.targetValue,
        thresholds,
        { brandCompanyTable, brandAliases: brandCompanyTable },
      )
    if (outcome === 'MISMATCH') {
      mismatches.push(field)
    } else if (outcome === 'REVIEW') {
      reviews.push(field)
    }
  }

  if (mismatches.length === 1) {
    const field = mismatches[0]
    if (field.key === 'brand' && field.reason) {
      return `FAIL: Brand — ${field.reason}`
    }
    return `FAIL: ${field.label} Mismatch`
  }
  if (mismatches.length > 1) {
    return `FAIL: ${mismatches.map((f) => f.label || f.key).join(', ')}`
  }

  for (const field of reviews) {
    if (field.key === 'brand' && field.reason) {
      return `NEEDS REVIEW: Brand — ${field.reason}`
    }
  }

  if (result.verdict === 'MANUAL_REVIEW') return 'Manual review required'
  if (result.verdict === 'FAIL') return 'FAIL: Verdict'
  return '—'
}
