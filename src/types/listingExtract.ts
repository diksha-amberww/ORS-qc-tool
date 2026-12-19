import type { QcCompareOutcome } from '../utils/qcThresholdComparison'
import type { LiveOutputRowSummary, LiveOutputStats, QcIdentityField, QcVerdict } from './qc'

export type ListingRawAttributes = Record<string, string | number | boolean | null>

export type AmazonListingExtract = {
  source: 'amazon'
  asin: string
  title: string
  brand: string
  modelNumber: string
  packSize: string
  upc: string
  imageUrl: string
  listingUrl: string
  marketplace?: string
  rawAttributes: ListingRawAttributes
}

export type VendorListingExtract = {
  source: 'vendor_website'
  sku: string
  title: string
  brand: string
  line: string
  modelNumber: string
  packSize: string
  upc: string
  imageUrl: string
  pageUrl: string
  rawAttributes: ListingRawAttributes
}

export type ListingComparison = {
  key: string
  label: string
  sourceValue: string
  targetValue: string
  outcome: QcCompareOutcome
  reason?: string
  score?: number
}

export type ClaudeUsageCall = {
  inputTokens: number
  outputTokens: number
}

export type ListingQcPayload = {
  identity: QcIdentityField[]
  verdict: QcVerdict
  comparisons: ListingComparison[]
  asinExtract: AmazonListingExtract
  vendorExtract: VendorListingExtract
  inputTokens: number
  outputTokens: number
  /** Per–API-call token usage (title + image) for tiered cost. */
  usageCalls?: ClaudeUsageCall[]
}

export type QcProcessRowSuccess = {
  ok: true
  persisted?: false
  result: ListingQcPayload
}

export type QcProcessRowFailure = {
  ok: false
  phase: 'amazon' | 'vendor' | 'compare'
  error: string
  kind?: string
  amazonExtract?: AmazonListingExtract | null
  vendorExtract?: VendorListingExtract | null
}

export type QcProcessRowPersistedSuccess = {
  ok: true
  persisted: true
  summary: LiveOutputRowSummary
  stats: LiveOutputStats
  brandPair: { sourceValue: string; targetValue: string } | null
  inputTokens: number
  outputTokens: number
  usageCalls?: ClaudeUsageCall[]
}

export type QcProcessRowResponse =
  | QcProcessRowSuccess
  | QcProcessRowPersistedSuccess
  | QcProcessRowFailure
