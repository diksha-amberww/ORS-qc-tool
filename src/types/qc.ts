/** Vendor-neutral QC result types for the reusable QC Template. */

export type QcVerdict = 'PASS' | 'FAIL' | 'MANUAL_REVIEW'

export type QcProcessStatus = 'idle' | 'running' | 'paused' | 'stopped' | 'done'

/** Product identity fields shown in the live results table (labels come from the vendor tool). */
export type QcIdentityField = {
  key: string
  label: string
  value: string
}

/** One compared attribute; field set varies by vendor. */
export type QcComparisonField = {
  key: string
  label: string
  sourceValue: string
  targetValue: string
  outcome?: 'MATCH' | 'MISMATCH' | 'REVIEW'
  /** Human-readable why this field matched / failed / needs review. */
  reason?: string
  /** Title/image Claude similarity score (1–100). */
  score?: number
}

/**
 * One finished SKU / product QC result.
 * Structure is fixed; identity + comparison fields are supplied by the vendor tool.
 */
export type QcResult = {
  id: string
  identity: QcIdentityField[]
  verdict: QcVerdict
  comparisons: QcComparisonField[]
  /** Optional column headers for the comparison detail view. */
  sourceColumnLabel?: string
  targetColumnLabel?: string
  /** Product image URLs for Vendor (source) and Amazon (target) inspection. */
  sourceImageUrl?: string
  targetImageUrl?: string
  /**
   * Complete raw scrape payloads for the SKU viewer.
   * Vendor tool supplies whatever shape it scraped; UI renders JSON as-is.
   */
  sourceRawExtract?: unknown
  targetRawExtract?: unknown
  /** Original upload-sheet row (used for export fields such as UPC Vendor). */
  inputRow?: Record<string, string>
  inputTokens?: number
  outputTokens?: number
  /** Per Claude call (title / image) for tiered AI cost. */
  usageCalls?: { inputTokens: number; outputTokens: number }[]
}

export type { QcLogEntry, LogCategory, LogCategoryInput, AppendLogInput } from './log'
export { LOG_CATEGORIES } from './log'

export type LiveCompareYesNo = 'YES' | 'NO' | '—'

export type LiveOutputFilter = 'all' | 'pass' | 'fail' | 'manual' | 'exceptions'

export type LiveOutputRowSummary = {
  seq: number
  id: string
  batchLabel?: string | null
  source: string
  verdict: QcVerdict
  isException: boolean
  sku: string
  asin: string
  brand: string
  brandRes: LiveCompareYesNo
  modelRes: LiveCompareYesNo
  packRes: LiveCompareYesNo
  upcRes: LiveCompareYesNo
  titleRes: LiveCompareYesNo
  imageRes: LiveCompareYesNo
  reason: string
  identitySummary: string
  inputTokens: number
  outputTokens: number
  costUsd: number
  createdAt: number
}

export type DiscoveredSchemaField = {
  key: string
  label: string
}

export type LiveOutputDiscoveredSchema = {
  sourceLabel: string
  targetLabel: string
  identityFields: DiscoveredSchemaField[]
  comparisonFields: DiscoveredSchemaField[]
}

export type LiveOutputStats = {
  totalCount: number
  counts: {
    all: number
    pass: number
    fail: number
    manual: number
    exceptions: number
  }
  batchCounts: {
    pass: number
    fail: number
    manual: number
  }
  aiTotals: {
    inputTokens: number
    outputTokens: number
    costUsd: number
  }
  runSeq: number
  currentBatchLabel: string | null
  startedAt: number | null
  batchOrigin: number
  discoveredSchema: LiveOutputDiscoveredSchema
}
