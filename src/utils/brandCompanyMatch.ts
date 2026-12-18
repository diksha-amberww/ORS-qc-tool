import type { BrandAliasPair } from '../types/brandAlias'
import type { QcCompareOutcome } from './qcThresholdComparison'

export type BrandCompareResult = {
  outcome: QcCompareOutcome
  reason: string
}

/** Parent labels dropped before core brand compare (e.g. Crescent/Wiss → Wiss). */
const IGNORED_PARENT_BRANDS = ['crescent'] as const

/** Trim ® ™ © and collapse whitespace before parent/core stripping. */
export function stripBrandDisplayTokens(value: string): string {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[®™©]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Remove ignored parent prefix (Crescent/, Crescent …) and return core brand text. */
export function stripIgnoredParentBrand(value: string): string {
  let s = stripBrandDisplayTokens(value)
  for (const parent of IGNORED_PARENT_BRANDS) {
    const slash = new RegExp(`^${parent}\\s*\\/\\s*(.+)$`, 'i')
    const slashMatch = slash.exec(s)
    if (slashMatch) {
      s = slashMatch[1].trim()
      continue
    }
    const prefix = new RegExp(`^${parent}(?:\\s+|[-/])(.+)$`, 'i')
    const prefixMatch = prefix.exec(s)
    if (prefixMatch) {
      s = prefixMatch[1].trim()
    }
  }
  return s
}

/**
 * Brand compare key: lowercase, letters and digits only.
 * Hyphens, spaces, underscores, &, and other symbols are removed.
 */
export function normalizeBrandName(value: string): string {
  return stripIgnoredParentBrand(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/** True when both sides are non-empty and equal after brand normalize. */
export function isCaseInsensitiveBrandMatch(vendorBrand: string, amazonBrand: string): boolean {
  const vendor = normalizeBrandName(vendorBrand)
  const amazon = normalizeBrandName(amazonBrand)
  return Boolean(vendor && amazon && vendor === amazon)
}

function hasSavedPair(
  vendorBrand: string,
  amazonBrand: string,
  pairs: readonly BrandAliasPair[],
): boolean {
  const vendor = normalizeBrandName(vendorBrand)
  const amazon = normalizeBrandName(amazonBrand)
  if (!vendor || !amazon || pairs.length === 0) return false
  return pairs.some(
    (row) =>
      normalizeBrandName(row.vendorBrand) === vendor && normalizeBrandName(row.amazonBrand) === amazon,
  )
}

/** Ordered brand QC: normalized name → saved vendor/Amazon pair → mismatch. */
export function compareBrandNames(
  vendorBrand: string,
  amazonBrand: string,
  pairs: readonly BrandAliasPair[] = [],
): BrandCompareResult {
  const vendor = normalizeBrandName(vendorBrand)
  const amazon = normalizeBrandName(amazonBrand)

  if (!vendor || !amazon) {
    return { outcome: 'REVIEW', reason: 'missing brand name' }
  }

  // PORTER CABLE / PORTER-CABLE / DeWalt / DEWALT → MATCH
  if (vendor === amazon) {
    return { outcome: 'MATCH', reason: 'exact same name' }
  }

  if (hasSavedPair(vendorBrand, amazonBrand, pairs)) {
    return { outcome: 'MATCH', reason: 'saved brand pair' }
  }

  return { outcome: 'MISMATCH', reason: 'different brand names' }
}
