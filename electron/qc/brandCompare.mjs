/**
 * Brand QC: normalized name (letters/digits only), then a saved vendor ↔ Amazon pair.
 * Different names with no saved pair are a mismatch.
 */

/**
 * @typedef {{ vendorBrand?: string, amazonBrand?: string, brand?: string, company?: string, parentCompany?: string }} BrandPairRow
 */

/**
 * @typedef {{
 *   outcome: 'MATCH' | 'MISMATCH' | 'REVIEW',
 *   reason: string,
 * }} BrandCompareResult
 */

/** Parent labels dropped before core brand compare (e.g. Crescent/Wiss → Wiss). */
const IGNORED_PARENT_BRANDS = ['crescent']

/** Trim ® ™ © and collapse whitespace before parent/core stripping. */
export function stripBrandDisplayTokens(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[®™©]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Remove ignored parent prefix (Crescent/, Crescent …) and return core brand text.
 * @param {string} value
 */
export function stripIgnoredParentBrand(value) {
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

/** Lowercase letters and digits only — strips spaces, hyphens, underscores, symbols. */
export function normalizeBrandName(value) {
  return stripIgnoredParentBrand(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/**
 * @param {string} vendorBrand
 * @param {string} amazonBrand
 */
export function isCaseInsensitiveBrandMatch(vendorBrand, amazonBrand) {
  const vendor = normalizeBrandName(vendorBrand)
  const amazon = normalizeBrandName(amazonBrand)
  return Boolean(vendor && amazon && vendor === amazon)
}

/**
 * @param {string} vendorBrand
 * @param {string} amazonBrand
 * @param {BrandPairRow[]} pairs
 */
function hasSavedPair(vendorBrand, amazonBrand, pairs) {
  const vendor = normalizeBrandName(vendorBrand)
  const amazon = normalizeBrandName(amazonBrand)
  if (!vendor || !amazon || !Array.isArray(pairs)) return false
  return pairs.some((row) => {
    const rowVendor = normalizeBrandName(row?.vendorBrand ?? row?.brand)
    const rowAmazon = normalizeBrandName(row?.amazonBrand ?? row?.company)
    return rowVendor === vendor && rowAmazon === amazon
  })
}

/**
 * @param {string} vendorBrand
 * @param {string} amazonBrand
 * @param {BrandPairRow[]} pairs
 * @returns {BrandCompareResult}
 */
export function compareBrandNames(vendorBrand, amazonBrand, pairs = []) {
  const vendor = normalizeBrandName(vendorBrand)
  const amazon = normalizeBrandName(amazonBrand)

  if (!vendor || !amazon) {
    return {
      outcome: 'REVIEW',
      reason: 'missing brand name',
    }
  }

  // PORTER CABLE / PORTER-CABLE / DeWalt / DEWALT → MATCH
  if (vendor === amazon) {
    return {
      outcome: 'MATCH',
      reason: 'exact same name',
    }
  }

  if (hasSavedPair(vendorBrand, amazonBrand, pairs)) {
    return {
      outcome: 'MATCH',
      reason: 'saved brand pair',
    }
  }

  return {
    outcome: 'MISMATCH',
    reason: 'different brand names',
  }
}
