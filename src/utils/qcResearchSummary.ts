import type { AmazonListingExtract, VendorListingExtract } from '../types/listingExtract'
import type { QcComparisonField, QcResult } from '../types/qc'

export const RESEARCH_COMPARE_FIELDS = [
  { key: 'title', label: 'Title', extractKey: 'title' },
  { key: 'brand', label: 'Brand Name', extractKey: 'brand' },
  { key: 'model', label: 'Model Number', extractKey: 'modelNumber' },
  { key: 'pack', label: 'Pack Size', extractKey: 'packSize' },
  { key: 'upc', label: 'UPC', extractKey: 'upc' },
  { key: 'image', label: 'Image', extractKey: 'imageUrl' },
] as const

export function isExtractedListingValue(value: unknown): boolean {
  const v = String(value ?? '').trim()
  return v !== '' && v !== '—' && v !== '---' && v.toLowerCase() !== 'n/a'
}

function readExtractField(extract: unknown, key: string): string {
  if (!extract || typeof extract !== 'object') return ''
  const value = (extract as Record<string, unknown>)[key]
  return typeof value === 'string' ? value : value == null ? '' : String(value)
}

export type ResearchFieldStatus = {
  key: string
  label: string
  vendorValue: string
  amazonValue: string
  vendorExtracted: boolean
  amazonExtracted: boolean
}

export type ResearchSideStatus = {
  attempted: boolean
  found: boolean
  summary: string
  extractedCount: number
  missingCount: number
}

function vendorFound(extract: unknown): boolean {
  if (!extract || typeof extract !== 'object') return false
  const attrs = (extract as VendorListingExtract).rawAttributes
  if (attrs && attrs.listingFound === false) return false
  return RESEARCH_COMPARE_FIELDS.some((field) =>
    isExtractedListingValue(readExtractField(extract, field.extractKey)),
  )
}

function amazonFound(extract: unknown): boolean {
  if (!extract || typeof extract !== 'object') return false
  return RESEARCH_COMPARE_FIELDS.some((field) =>
    isExtractedListingValue(readExtractField(extract, field.extractKey)),
  )
}

export function researchFieldsFromResult(result: QcResult): ResearchFieldStatus[] {
  const vendor = result.sourceRawExtract
  const amazon = result.targetRawExtract
  return RESEARCH_COMPARE_FIELDS.map((field) => {
    const fromCompare = result.comparisons.find((row) => row.key === field.key)
    const vendorValue = fromCompare?.sourceValue ?? readExtractField(vendor, field.extractKey)
    const amazonValue = fromCompare?.targetValue ?? readExtractField(amazon, field.extractKey)
    return {
      key: field.key,
      label: field.label,
      vendorValue,
      amazonValue,
      vendorExtracted: isExtractedListingValue(vendorValue),
      amazonExtracted: isExtractedListingValue(amazonValue),
    }
  })
}

export function researchErrorMessage(result: QcResult): string {
  const errorField = result.comparisons.find((field) => field.key === 'error')
  const fromField = errorField?.targetValue?.trim() || errorField?.sourceValue?.trim()
  if (fromField) return fromField
  const vendor = result.sourceRawExtract as VendorListingExtract | undefined
  const scrapeError = vendor?.rawAttributes?.scrapeError
  if (typeof scrapeError === 'string' && scrapeError.trim()) return scrapeError.trim()
  return ''
}

export function summarizeResearchSides(result: QcResult): {
  vendor: ResearchSideStatus
  amazon: ResearchSideStatus
  headline: string
} {
  const fields = researchFieldsFromResult(result)
  const vendorExtracted = fields.filter((field) => field.vendorExtracted).length
  const amazonExtracted = fields.filter((field) => field.amazonExtracted).length
  const vendorAttempted = result.sourceRawExtract != null || Boolean(researchErrorMessage(result))
  const amazonAttempted = result.targetRawExtract != null
  const vendor = {
    attempted: vendorAttempted,
    found: vendorFound(result.sourceRawExtract),
    summary: vendorFound(result.sourceRawExtract)
      ? `Vendor listing found · ${vendorExtracted}/${fields.length} fields extracted`
      : vendorAttempted
        ? 'Vendor listing not found — no product data extracted'
        : 'Vendor research was not stored for this row',
    extractedCount: vendorExtracted,
    missingCount: fields.length - vendorExtracted,
  }
  const amazon = {
    attempted: amazonAttempted,
    found: amazonFound(result.targetRawExtract),
    summary: amazonFound(result.targetRawExtract)
      ? `Amazon listing found · ${amazonExtracted}/${fields.length} fields extracted`
      : amazonAttempted
        ? 'Amazon extract stored but no listing fields were present'
        : 'Amazon research was not stored for this row',
    extractedCount: amazonExtracted,
    missingCount: fields.length - amazonExtracted,
  }
  const error = researchErrorMessage(result)
  const headline = error
    ? error
    : vendor.found && amazon.found
      ? 'Vendor and Amazon research data were both found.'
      : !vendor.found && amazon.found
        ? 'Amazon data was found. Vendor data was missing.'
        : vendor.found && !amazon.found
          ? 'Vendor data was found. Amazon data was missing.'
          : 'No listing data was found for this SKU.'
  return { vendor, amazon, headline }
}

export function researchComparisons(
  vendor: VendorListingExtract | null | undefined,
  amazon: AmazonListingExtract | null | undefined,
  errorMessage: string,
): QcComparisonField[] {
  const fields: QcComparisonField[] = RESEARCH_COMPARE_FIELDS.map((field) => {
    const sourceValue = readExtractField(vendor, field.extractKey)
    const targetValue = readExtractField(amazon, field.extractKey)
    const vendorOk = isExtractedListingValue(sourceValue)
    const amazonOk = isExtractedListingValue(targetValue)
    return {
      key: field.key,
      label: field.label,
      sourceValue: sourceValue || '—',
      targetValue: targetValue || '—',
      outcome: 'REVIEW',
      reason: !vendorOk && !amazonOk
        ? 'Not extracted from vendor or Amazon'
        : !vendorOk
          ? 'Not extracted from vendor'
          : !amazonOk
            ? 'Not extracted from Amazon'
            : 'Extracted; comparison skipped because the vendor listing was missing',
    }
  })
  fields.unshift({
    key: 'error',
    label: 'QC error',
    sourceValue: '—',
    targetValue: errorMessage,
    outcome: 'REVIEW',
    reason: errorMessage,
  })
  return fields
}
