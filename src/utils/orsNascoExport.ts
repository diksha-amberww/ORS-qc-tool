import type { QcComparisonField, QcResult, QcVerdict } from '../types/qc'

const MISSING_MARKERS = new Set(['—', '-', '---', 'n/a', 'na', 'null', 'undefined'])

export const ORS_NASCO_EXPORT_HEADERS = [
  'ASIN',
  'VENDOR MODEL',
  'VERDICT',
  'Pack Size Vendor',
  'Pack Size Amazon',
  'Pack Size Result (YES/NO)',
  'Brand Vendor',
  'Brand Amazon',
  'Brand Result (YES/NO)',
  'Title Vendor',
  'Title Amazon',
  'Title Result',
  'Title Comparison (YES/NO)',
  'Model Number Vendor',
  'Model Number Amazon',
  'Model Number Result',
  'UPC Vendor',
  'UPC Amazon',
  'UPC Result',
  'Image Comparison Percentage',
  'Image Result',
  'All available Pack Size-related attributes from Vendor',
  'All available Pack Size-related attributes from Amazon',
  'Specifications Full List Amazon',
  'Specifications Full List Vendor',
  'Specifications Result (YES/NO)',
  'Description Vendor',
  'Description Amazon',
  'Description Result (YES/NO)',
  'Vendor SKU',
  'SKU Amazon',
  'SKU Result (YES/NO)',
  'Item Size Vendor',
  'Item Size Amazon',
  'Item Size Result (YES/NO)',
  'Price Vendor',
  'Price Amazon',
  'Price Result (YES/NO)',
  'Fail Reason',
  'Vendor Product URL',
  'Amazon URL',
  'Timestamp',
  'Title Comparison Percentage',
  'Title Comparison Reason',
  'Image Comparison Reason',
  'Brand Comparison Reason',
  'Model Comparison Reason',
  'Vendor Product Type',
  'Amazon Product Types',
  'Product Type Result (YES/NO)',
  'Vendor UOM',
  'Vendor Packing',
  'Vendor Min Order',
  'Vendor Packaged Quantity',
  'Amazon Number of Items',
  'Amazon Package Quantity',
  'Amazon Unit Count',
  'Amazon Number of Pieces',
  'Amazon Size',
  'Amazon Inner Count',
  'Amazon Inner Unit Type',
  'Vendor Standard Pack',
  'Vendor Pack Unit',
  'Vendor Per Unit',
  'Vendor Raw Pack',
  'Amazon Pack Size Units',
  'Amazon Pack Of',
  'Amazon Case Of',
  'Amazon Volume',
  'Authorized',
] as const

export type OrsNascoExportHeader = (typeof ORS_NASCO_EXPORT_HEADERS)[number]

function isBlank(value: unknown): boolean {
  if (value == null) return true
  const trimmed = String(value).trim()
  if (!trimmed) return true
  return MISSING_MARKERS.has(trimmed.toLowerCase())
}

function cell(value: unknown): string {
  if (isBlank(value)) return ''
  return String(value).trim()
}

function identityValue(result: QcResult, ...keys: string[]): string {
  for (const key of keys) {
    const field = result.identity.find((f) => f.key === key)
    if (!isBlank(field?.value)) return String(field?.value).trim()
  }
  return ''
}

function comparisonField(result: QcResult, key: string): QcComparisonField | undefined {
  return result.comparisons.find((c) => c.key === key)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function rawAttrs(extract: unknown): Record<string, unknown> {
  return asRecord(asRecord(extract)?.rawAttributes) ?? {}
}

function extractString(extract: unknown, key: string): string {
  const obj = asRecord(extract)
  if (!obj) return ''
  return cell(obj[key])
}

function attrString(attrs: Record<string, unknown>, key: string): string {
  return cell(attrs[key])
}

function yesNo(outcome: QcComparisonField['outcome'] | undefined): string {
  if (!outcome) return ''
  return outcome === 'MATCH' ? 'YES' : 'NO'
}

function scoreOnly(score: number | undefined): string {
  if (typeof score !== 'number' || !Number.isFinite(score)) return ''
  return String(Math.round(score))
}

function verdictLabel(verdict: QcVerdict): string {
  if (verdict === 'PASS') return 'PASS'
  if (verdict === 'FAIL') return 'FAIL'
  return 'NEEDS REVIEW'
}

function normalizeLoose(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function bothPresentYesNo(left: string, right: string): string {
  if (!left || !right) return ''
  return normalizeLoose(left) === normalizeLoose(right) ? 'YES' : 'NO'
}

function pickAmazonAttribute(attributes: Record<string, unknown> | null, keys: string[]): string {
  if (!attributes) return ''
  for (const key of keys) {
    const node = attributes[key]
    if (node == null) continue
    if (Array.isArray(node) && node[0] && typeof node[0] === 'object') {
      const value = (node[0] as { value?: unknown }).value
      const text = cell(value)
      if (text) return text
    }
    const direct = cell(node)
    if (direct) return direct
  }
  return ''
}

function amazonAttributes(extract: unknown): Record<string, unknown> | null {
  const attrs = rawAttrs(extract)
  const spApi = asRecord(attrs.spApi)
  const nested = asRecord(spApi?.attributes)
  return nested
}

function amazonProductTypes(extract: unknown): string {
  const spApi = asRecord(rawAttrs(extract).spApi)
  const types = spApi?.productTypes
  if (!Array.isArray(types)) return ''
  const names = types
    .map((entry) => {
      if (typeof entry === 'string') return entry
      const rec = asRecord(entry)
      return cell(rec?.productType ?? rec?.displayName ?? rec?.name)
    })
    .filter(Boolean)
  return names.join('; ')
}

function flattenAmazonAttributes(attributes: Record<string, unknown> | null): string {
  if (!attributes) return ''
  const parts: string[] = []
  for (const [key, node] of Object.entries(attributes)) {
    const value = pickAmazonAttribute({ [key]: node }, [key])
    if (value) parts.push(`${key}: ${value}`)
  }
  return parts.join('; ')
}

function parseVendorSpecMap(specifications: string): Record<string, string> {
  const map: Record<string, string> = {}
  if (!specifications) return map
  for (const part of specifications.split(';')) {
    const idx = part.indexOf(':')
    if (idx <= 0) continue
    const name = part.slice(0, idx).trim().toLowerCase()
    const value = part.slice(idx + 1).trim()
    if (name && value) map[name] = value
  }
  return map
}

function vendorItemSize(specifications: string): string {
  const map = parseVendorSpecMap(specifications)
  return cell(map.size ?? map['item size'] ?? map['item size (in)'] ?? map.length)
}

function vendorRawPack(
  standardPack: string,
  packUnit: string,
  perUnit: string,
  uom: string,
  specifications: string,
): string {
  if (standardPack) return standardPack
  if (packUnit && perUnit) return `${packUnit}/${perUnit}`
  const specQty = cell(parseVendorSpecMap(specifications).quantity)
  if (specQty) return specQty
  return uom || ''
}

function vendorProductType(breadcrumbs: string): string {
  if (!breadcrumbs) return ''
  const parts = breadcrumbs.split('>').map((p) => p.trim()).filter(Boolean)
  return parts[parts.length - 1] ?? ''
}

function formatPrice(value: unknown): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value === 0) return ''
    return String(value)
  }
  const text = cell(value)
  if (!text) return ''
  const n = Number.parseFloat(text.replace(/[^0-9.-]+/g, ''))
  if (!Number.isFinite(n) || n === 0) return ''
  return text
}

function failReason(result: QcResult): string {
  const errorField = comparisonField(result, 'error')
  if (!isBlank(errorField?.targetValue)) return cell(errorField?.targetValue)
  if (result.verdict === 'PASS') return ''
  const mismatches = result.comparisons
    .filter((c) => c.key !== 'error' && c.outcome === 'MISMATCH')
    .map((c) => c.label)
  if (mismatches.length) return mismatches.join(', ')
  if (result.verdict === 'FAIL') return 'Verdict FAIL'
  return 'Manual review'
}

function inputUpc(result: QcResult): string {
  const row = result.inputRow
  if (!row) return ''
  return cell(row.upc ?? row.UPC)
}

function joinPresentAttributes(pairs: Array<[string, string]>): string {
  return pairs
    .filter(([, value]) => !isBlank(value))
    .map(([label, value]) => `${label}: ${value}`)
    .join('; ')
}

export function buildOrsNascoExportValues(result: QcResult): string[] {
  const vendor = result.sourceRawExtract
  const amazon = result.targetRawExtract
  const vendorAttrs = rawAttrs(vendor)
  const amazonCatalogAttrs = amazonAttributes(amazon)

  const pack = comparisonField(result, 'pack')
  const brand = comparisonField(result, 'brand')
  const title = comparisonField(result, 'title')
  const model = comparisonField(result, 'model')
  const upc = comparisonField(result, 'upc')
  const image = comparisonField(result, 'image')

  const vendorSpecs = attrString(vendorAttrs, 'specifications')
  const amazonSpecs = flattenAmazonAttributes(amazonCatalogAttrs)
  const vendorDesc = attrString(vendorAttrs, 'description')
  const amazonDesc = pickAmazonAttribute(amazonCatalogAttrs, [
    'product_description',
    'item_description',
    'bullet_point',
  ])
  const itemSizeVendor = vendorItemSize(vendorSpecs)
  const itemSizeAmazon = pickAmazonAttribute(amazonCatalogAttrs, ['size'])
  const titleVendor = cell(title?.sourceValue) || extractString(vendor, 'title')
  const titleAmazon = cell(title?.targetValue) || extractString(amazon, 'title')
  const amazonListPrice =
    formatPrice(
      pickAmazonAttribute(amazonCatalogAttrs, ['list_price', 'buying_price', 'our_price']),
    ) || formatPrice(rawAttrs(amazon).priceUsd)
  const vendorModel = cell(model?.sourceValue) || extractString(vendor, 'modelNumber')
  const amazonModel = cell(model?.targetValue) || extractString(amazon, 'modelNumber')
  const vendorSku = identityValue(result, 'sku', 'part_sku', 'vendor_sku') || cell(result.id)
  const amazonSku = extractString(amazon, 'sku')
  const vendorPackSize = cell(pack?.sourceValue) || extractString(vendor, 'packSize')
  const amazonPackSize = cell(pack?.targetValue) || extractString(amazon, 'packSize')
  const vendorPackagedQuantity = extractString(vendor, 'packSize')
  const vendorUom = attrString(vendorAttrs, 'unitOfMeasure')
  const vendorPackUnit = attrString(vendorAttrs, 'pack_unit')
  const vendorStandardPack = attrString(vendorAttrs, 'standardPack')
  const vendorPerUnit = attrString(vendorAttrs, 'per_unit')
  const vendorRawPackValue = vendorRawPack(
    vendorStandardPack,
    vendorPackUnit,
    vendorPerUnit,
    vendorUom,
    vendorSpecs,
  )
  const amazonNumberOfItems = pickAmazonAttribute(amazonCatalogAttrs, ['number_of_items'])
  const amazonPackageQuantity = pickAmazonAttribute(amazonCatalogAttrs, ['item_package_quantity'])
  const amazonUnitCount = pickAmazonAttribute(amazonCatalogAttrs, ['unit_count'])
  const amazonNumberOfPieces = pickAmazonAttribute(amazonCatalogAttrs, [
    'number_of_pieces',
    'item_count',
    'piece_count',
  ])
  const amazonInnerCount = pickAmazonAttribute(amazonCatalogAttrs, ['inner_count', 'inner_pack_count'])
  const amazonInnerUnitType = pickAmazonAttribute(amazonCatalogAttrs, ['inner_unit_type', 'unit_count_type'])
  const amazonPackSizeUnits = pickAmazonAttribute(amazonCatalogAttrs, [
    'unit_count_type',
    'item_package_quantity_unit',
  ])
  const amazonPackOf = pickAmazonAttribute(amazonCatalogAttrs, ['pack_of', 'item_package_quantity'])
  const amazonCaseOf = pickAmazonAttribute(amazonCatalogAttrs, ['case_of', 'case_pack_quantity'])
  const amazonVolume = pickAmazonAttribute(amazonCatalogAttrs, [
    'item_volume',
    'volume',
    'item_display_volume',
  ])
  const vendorProductTypeValue = vendorProductType(attrString(vendorAttrs, 'breadcrumbs'))
  const amazonProductTypesValue = amazonProductTypes(amazon)
  const priceVendor = formatPrice(vendorAttrs.priceUsd)

  const row: Record<OrsNascoExportHeader, string> = {
    ASIN: identityValue(result, 'listing_id', 'asin'),
    'VENDOR MODEL': vendorModel,
    VERDICT: verdictLabel(result.verdict),
    'Pack Size Vendor': vendorPackSize,
    'Pack Size Amazon': amazonPackSize,
    'Pack Size Result (YES/NO)': yesNo(pack?.outcome),
    'Brand Vendor': cell(brand?.sourceValue) || extractString(vendor, 'brand'),
    'Brand Amazon': cell(brand?.targetValue) || extractString(amazon, 'brand'),
    'Brand Result (YES/NO)': yesNo(brand?.outcome),
    'Title Vendor': titleVendor,
    'Title Amazon': titleAmazon,
    'Title Result': cell(title?.reason),
    'Title Comparison (YES/NO)': yesNo(title?.outcome),
    'Model Number Vendor': vendorModel,
    'Model Number Amazon': amazonModel,
    'Model Number Result': yesNo(model?.outcome),
    'UPC Vendor': inputUpc(result),
    'UPC Amazon': cell(upc?.targetValue) || extractString(amazon, 'upc'),
    'UPC Result': yesNo(upc?.outcome),
    'Image Comparison Percentage': scoreOnly(image?.score),
    'Image Result': yesNo(image?.outcome),
    'All available Pack Size-related attributes from Vendor': joinPresentAttributes([
      ['packSize', vendorPackSize],
      ['unitOfMeasure', vendorUom],
      ['pack_unit', vendorPackUnit],
      ['standardPack', vendorStandardPack],
      ['per_unit', vendorPerUnit],
      ['Vendor Packaged Quantity', vendorPackagedQuantity],
    ]),
    'All available Pack Size-related attributes from Amazon': joinPresentAttributes([
      ['packSize', amazonPackSize],
      ['number_of_items', amazonNumberOfItems],
      ['item_package_quantity', amazonPackageQuantity],
      ['unit_count', amazonUnitCount],
      ['number_of_pieces', amazonNumberOfPieces],
      ['inner_count', amazonInnerCount],
      ['inner_unit_type', amazonInnerUnitType],
      ['unit_count_type', amazonPackSizeUnits],
      ['pack_of', amazonPackOf],
      ['case_of', amazonCaseOf],
      ['item_volume', amazonVolume],
      ['Amazon Pack Size Units', amazonPackSizeUnits],
    ]),
    'Specifications Full List Amazon': amazonSpecs,
    'Specifications Full List Vendor': vendorSpecs,
    'Specifications Result (YES/NO)': bothPresentYesNo(vendorSpecs, amazonSpecs),
    'Description Vendor': vendorDesc,
    'Description Amazon': amazonDesc,
    'Description Result (YES/NO)': bothPresentYesNo(vendorDesc, amazonDesc),
    'Vendor SKU': vendorSku,
    'SKU Amazon': amazonSku,
    'SKU Result (YES/NO)': bothPresentYesNo(vendorSku, amazonSku),
    'Item Size Vendor': itemSizeVendor,
    'Item Size Amazon': itemSizeAmazon,
    'Item Size Result (YES/NO)': bothPresentYesNo(itemSizeVendor, itemSizeAmazon),
    'Price Vendor': priceVendor,
    'Price Amazon': amazonListPrice,
    'Price Result (YES/NO)': bothPresentYesNo(priceVendor, amazonListPrice),
    'Fail Reason': failReason(result),
    'Vendor Product URL': extractString(vendor, 'pageUrl'),
    'Amazon URL': extractString(amazon, 'listingUrl'),
    Timestamp: attrString(vendorAttrs, 'lastCrawledAt') || attrString(rawAttrs(amazon), 'lastCrawledAt'),
    'Title Comparison Percentage': scoreOnly(title?.score),
    'Title Comparison Reason': cell(title?.reason),
    'Image Comparison Reason': cell(image?.reason),
    'Brand Comparison Reason': cell(brand?.reason),
    'Model Comparison Reason': cell(model?.reason),
    'Vendor Product Type': vendorProductTypeValue,
    'Amazon Product Types': amazonProductTypesValue,
    'Product Type Result (YES/NO)': bothPresentYesNo(vendorProductTypeValue, amazonProductTypesValue),
    'Vendor UOM': vendorUom,
    'Vendor Packing': vendorPackUnit || vendorStandardPack,
    'Vendor Min Order': '',
    'Vendor Packaged Quantity': vendorPackagedQuantity,
    'Amazon Number of Items': amazonNumberOfItems,
    'Amazon Package Quantity': amazonPackageQuantity,
    'Amazon Unit Count': amazonUnitCount,
    'Amazon Number of Pieces': amazonNumberOfPieces,
    'Amazon Size': itemSizeAmazon,
    'Amazon Inner Count': amazonInnerCount,
    'Amazon Inner Unit Type': amazonInnerUnitType,
    'Vendor Standard Pack': vendorStandardPack,
    'Vendor Pack Unit': vendorPackUnit,
    'Vendor Per Unit': vendorPerUnit,
    'Vendor Raw Pack': vendorRawPackValue,
    'Amazon Pack Size Units': amazonPackSizeUnits,
    'Amazon Pack Of': amazonPackOf,
    'Amazon Case Of': amazonCaseOf,
    'Amazon Volume': amazonVolume,
    Authorized: '',
  }

  return ORS_NASCO_EXPORT_HEADERS.map((header) => row[header])
}
