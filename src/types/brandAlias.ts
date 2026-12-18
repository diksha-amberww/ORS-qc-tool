/** One saved Amazon ↔ vendor brand pair that counts as a QC brand match. */
export type BrandAlias = {
  id: string
  amazonBrand: string
  vendorBrand: string
}

export type BrandAliasPair = Pick<BrandAlias, 'amazonBrand' | 'vendorBrand'>

/** @deprecated Prefer BrandAliasPair — kept for call sites still using the company-table name. */
export type BrandCompanyRow = BrandAlias & {
  brand?: string
  company?: string
  parentCompany?: string
}
