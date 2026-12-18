import type { BrandAliasPair } from '../types/brandAlias'
import { compareBrandNames } from './brandCompanyMatch'

/** True when brand QC resolves to MATCH (exact name or saved vendor/Amazon pair). */
export function isBrandAliasMatch(
  vendorBrand: string,
  amazonBrand: string,
  aliases: readonly BrandAliasPair[],
): boolean {
  return compareBrandNames(vendorBrand, amazonBrand, aliases).outcome === 'MATCH'
}
