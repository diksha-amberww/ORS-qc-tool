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
  brandAliases: readonly BrandAliasPair[],
): QcCompareOutcome | null {
  const field = result.comparisons.find((c) => c.key === comparisonKey)
  if (!field) return null
  return comparisonOutcomeForKey(
    field.key,
    field.sourceValue,
    field.targetValue,
    thresholds,
    { brandAliases },
  )
}

export function liveOutputCompareYesNo(
  result: QcResult,
  comparisonKey: string,
  thresholds: QcThresholdSettings,
  brandAliases: readonly BrandAliasPair[],
): LiveCompareResult {
  const outcome = compareOutcome(result, comparisonKey, thresholds, brandAliases)
  if (outcome === 'MATCH') return 'YES'
  if (outcome === 'MISMATCH') return 'NO'
  return '—'
}

export function liveOutputReason(
  result: QcResult,
  thresholds: QcThresholdSettings,
  brandAliases: readonly BrandAliasPair[],
): string {
  const errorField = result.comparisons.find((c) => c.key === 'error')
  if (errorField?.targetValue?.trim()) {
    const msg = errorField.targetValue.trim()
    return msg.startsWith('FAIL:') ? msg : `FAIL: ${msg}`
  }

  if (result.verdict === 'PASS') return '—'

  for (const field of result.comparisons) {
    if (field.key === 'error') continue
    const outcome = comparisonOutcomeForKey(
      field.key,
      field.sourceValue,
      field.targetValue,
      thresholds,
      { brandAliases },
    )
    if (outcome === 'MISMATCH') {
      return `FAIL: ${field.label} Mismatch`
    }
  }

  if (result.verdict === 'MANUAL_REVIEW') return 'Manual review required'
  if (result.verdict === 'FAIL') return 'FAIL: Verdict'
  return '—'
}
