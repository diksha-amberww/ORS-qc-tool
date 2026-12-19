import type {
  AmazonListingExtract,
  ListingQcPayload,
  VendorListingExtract,
} from '../../types/listingExtract'
import type { QcResult } from '../../types/qc'
import type { SandboxQcResult } from '../../data/sandboxQc'
import { tokenCostUsd } from '../../utils/aiPricing'
import { researchComparisons } from '../../utils/qcResearchSummary'
import { sandboxQcResultToQcResult } from './sandboxToQcResult'
import type { InputRow } from '../../utils/inputParse'

/** Map backend listing QC payload into live `QcResult`. */
export function listingQcPayloadToSandboxQcResult(payload: ListingQcPayload): SandboxQcResult {
  const costUsd = tokenCostUsd(
    payload.inputTokens,
    payload.outputTokens,
    payload.usageCalls,
  )
  return {
    ...payload,
    fetched: payload.asinExtract,
    costUsd,
    estimatedX1000Usd: costUsd * 1000,
  }
}

export function listingQcPayloadToQcResult(payload: ListingQcPayload): QcResult {
  return sandboxQcResultToQcResult(listingQcPayloadToSandboxQcResult(payload))
}

function pickRow(row: InputRow, ...keys: string[]): string {
  for (const key of keys) {
    const v = row[key]?.trim()
    if (v) return v
  }
  return ''
}

function emptyVendorExtract(sku: string, errorMessage: string, kind?: string): VendorListingExtract {
  return {
    source: 'vendor_website',
    sku,
    title: '',
    brand: '',
    line: '',
    modelNumber: '',
    packSize: '',
    upc: '',
    imageUrl: '',
    pageUrl: `https://www.orsnasco.com/product/${encodeURIComponent(sku)}`,
    rawAttributes: {
      scrapeError: errorMessage,
      scrapeKind: kind ?? 'unknown',
      listingFound: false,
    },
  }
}

export type ResearchMissPayload = {
  errorMessage: string
  kind?: string
  amazonExtract?: AmazonListingExtract | null
  vendorExtract?: VendorListingExtract | null
}

/** Inspectable MANUAL REVIEW row when vendor research misses (e.g. HTTP 404). */
export function buildResearchMissQcResult(row: InputRow, payload: ResearchMissPayload): QcResult {
  const sku = pickRow(row, 'part_sku', 'sku') || 'SKU-UNKNOWN'
  const amazon = payload.amazonExtract ?? null
  const vendor = payload.vendorExtract ?? emptyVendorExtract(sku, payload.errorMessage, payload.kind)
  const asin =
    (amazon?.asin && amazon.asin.trim()) || pickRow(row, 'asin') || '—'
  const brand = amazon?.brand?.trim() || pickRow(row, 'brand') || '—'
  const errorMessage = payload.errorMessage.trim() || 'Vendor listing was not found.'

  return {
    id: sku,
    identity: [
      { key: 'sku', label: 'SKU', value: sku },
      { key: 'listing_id', label: 'ASIN', value: asin },
      { key: 'brand', label: 'Brand', value: brand },
    ],
    verdict: 'MANUAL_REVIEW',
    comparisons: researchComparisons(vendor, amazon, errorMessage),
    sourceColumnLabel: 'Vendor',
    targetColumnLabel: 'Amazon',
    sourceImageUrl: vendor.imageUrl || undefined,
    targetImageUrl: amazon?.imageUrl || undefined,
    sourceRawExtract: vendor,
    targetRawExtract: amazon ?? undefined,
  }
}

/** Fallback QC row when Amazon fetch or compare fails (batch does not stall). */
export function buildFailedQcResult(row: InputRow, errorMessage: string): QcResult {
  return buildResearchMissQcResult(row, { errorMessage, kind: 'unknown' })
}
