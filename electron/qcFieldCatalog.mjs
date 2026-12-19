/** Mirrors `src/data/inputFields.ts` — keep in sync for main-process validation. */
export const AVAILABLE_INPUT_FIELDS = [
  { id: 'asin', label: 'ASIN', kind: 'asin' },
  { id: 'upc', label: 'Product ID', kind: 'upc', aliases: ['Product ID', 'Product_ID', 'UPC'] },
  { id: 'part_sku', label: 'SKU', aliases: ['SKU', 'PART SKU', 'Vendor SKU'] },
  { id: 'brand', label: 'Brand' },
  { id: 'line', label: 'Line' },
]

export function getFieldById(id) {
  return AVAILABLE_INPUT_FIELDS.find((f) => f.id === id)
}

export function fieldsFromIds(ids) {
  return ids.map((id) => getFieldById(id)).filter(Boolean)
}

export function normalizeHeader(value) {
  return value.trim().toLowerCase().replace(/[\s_]+/g, ' ')
}
