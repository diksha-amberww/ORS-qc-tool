import type { BrandAliasPair } from '../types/brandAlias'
import type { QcCompareOutcome } from './qcThresholdComparison'

export type BrandCompareResult = {
  outcome: QcCompareOutcome
  reason: string
}

/** Parent labels dropped before core brand compare (e.g. Crescent/Wiss → Wiss). */
const IGNORED_PARENT_BRANDS = ['crescent'] as const

const MISSING_BRAND_MARKERS = new Set(['', '—', '-', '---', 'n/a', 'na', 'null', 'undefined'])

const GENERIC_BRAND_STOPWORDS = new Set([
  'tool',
  'tools',
  'power',
  'electric',
  'electrical',
  'industrial',
  'industry',
  'industries',
  'product',
  'products',
  'equipment',
  'supply',
  'supplies',
  'mfg',
  'manufacturing',
  'manufacturer',
  'inc',
  'incorporated',
  'llc',
  'ltd',
  'limited',
  'corp',
  'corporation',
  'co',
  'company',
  'companies',
  'group',
  'intl',
  'international',
  'usa',
  'brand',
  'brands',
  'the',
  'and',
  'of',
  'by',
])

const LEGAL_STOPWORDS = new Set([
  'inc',
  'incorporated',
  'llc',
  'ltd',
  'limited',
  'corp',
  'corporation',
  'co',
  'company',
  'the',
  'and',
  'of',
  'by',
])

/** Trim ® ™ ©, invisible directional marks, and collapse whitespace before parent/core stripping. */
export function stripBrandDisplayTokens(value: string): string {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[®™©]/g, '')
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripPossessives(value: string): string {
  return String(value ?? '').replace(/['’]s\b/gi, '')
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
 * Hyphens, spaces, underscores, &, possessives, and other symbols are removed.
 */
export function normalizeBrandName(value: string): string {
  return stripPossessives(stripIgnoredParentBrand(value))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

export function extractBrandCoreTokens(value: string): string[] {
  const cleaned = stripPossessives(stripIgnoredParentBrand(value)).toLowerCase()
  const rawTokens = cleaned.split(/[^a-z0-9]+/).filter(Boolean)
  if (rawTokens.length === 0) return []

  let tokens = rawTokens.filter((t) => !GENERIC_BRAND_STOPWORDS.has(t))
  if (tokens.length === 0) {
    tokens = rawTokens.filter((t) => !LEGAL_STOPWORDS.has(t))
  }
  if (tokens.length === 0) {
    tokens = rawTokens
  }
  if (tokens.length === 1) return tokens
  const filtered = tokens.filter((t) => t.length >= 2)
  return filtered.length > 0 ? filtered : tokens
}

function isPartialBrandTokenMatch(
  a: string,
  b: string,
  aSingleToken: boolean,
  bSingleToken: boolean,
): boolean {
  if (!a || !b) return false
  const [shorter, longer, shorterIsSingle] =
    a.length <= b.length ? [a, b, aSingleToken] : [b, a, bSingleToken]
  if (shorter.length >= 4 && longer.includes(shorter)) return true
  if (
    shorter.length === 3 &&
    shorterIsSingle &&
    (longer.startsWith(shorter) || longer.endsWith(shorter))
  ) {
    return true
  }
  if (shorter.length === 2 && /\d/.test(shorter) && longer.startsWith(shorter)) {
    return true
  }
  return false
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

/** Ordered brand QC: normalized name → saved vendor/Amazon pair → 1-keyword / partial keyword → mismatch. */
export function compareBrandNames(
  vendorBrand: string,
  amazonBrand: string,
  pairs: readonly BrandAliasPair[] = [],
): BrandCompareResult {
  const vendorDisplay = stripBrandDisplayTokens(vendorBrand).toLowerCase()
  const amazonDisplay = stripBrandDisplayTokens(amazonBrand).toLowerCase()
  const vendor = normalizeBrandName(vendorBrand)
  const amazon = normalizeBrandName(amazonBrand)

  if (
    !vendor ||
    !amazon ||
    MISSING_BRAND_MARKERS.has(vendorDisplay) ||
    MISSING_BRAND_MARKERS.has(amazonDisplay)
  ) {
    return { outcome: 'REVIEW', reason: 'missing brand name' }
  }

  // PORTER CABLE / PORTER-CABLE / DeWalt / DEWALT → MATCH
  if (vendor === amazon) {
    return { outcome: 'MATCH', reason: 'exact same name' }
  }

  if (hasSavedPair(vendorBrand, amazonBrand, pairs)) {
    return { outcome: 'MATCH', reason: 'saved brand pair' }
  }

  const vTokens = extractBrandCoreTokens(vendorBrand)
  const aTokens = extractBrandCoreTokens(amazonBrand)
  const aTokenSet = new Set(aTokens)

  for (const vt of vTokens) {
    if (vt.length >= 2 && aTokenSet.has(vt)) {
      return { outcome: 'MATCH', reason: 'brand keyword match' }
    }
  }

  const vJoined = vTokens.join('')
  const aJoined = aTokens.join('')
  if (vJoined && aJoined) {
    const [shorter, longer] =
      vJoined.length <= aJoined.length ? [vJoined, aJoined] : [aJoined, vJoined]
    if (
      (shorter.length >= 4 && longer.includes(shorter)) ||
      (shorter.length === 3 && (longer.startsWith(shorter) || longer.endsWith(shorter))) ||
      (shorter.length === 2 && /\d/.test(shorter) && longer.startsWith(shorter))
    ) {
      return { outcome: 'MATCH', reason: 'partial brand match' }
    }
  }

  const vSingle = vTokens.length === 1
  const aSingle = aTokens.length === 1
  for (const vt of vTokens) {
    for (const at of aTokens) {
      if (isPartialBrandTokenMatch(vt, at, vSingle, aSingle)) {
        return { outcome: 'MATCH', reason: 'partial brand match' }
      }
    }
  }

  return { outcome: 'MISMATCH', reason: 'different brand names' }
}
