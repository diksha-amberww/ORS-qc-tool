/** Example catalog for this QC template — vendors pick which fields apply. */
export type InputFieldKind = 'text' | 'asin' | 'upc'

export type InputFieldDef = {
  id: string
  label: string
  kind?: InputFieldKind
  /** Optional alternate header names accepted when parsing CSV/TSV headers. */
  aliases?: string[]
}

/** Fixed columns for the Upload page (order: ASIN, Product ID, SKU). */
export const UPLOAD_FIELD_IDS: readonly string[] = ['asin', 'upc', 'part_sku']

/** Available columns a vendor may enable for their QC tool. Not permanently required. */
export const AVAILABLE_INPUT_FIELDS: InputFieldDef[] = [
  { id: 'asin', label: 'ASIN', kind: 'asin' },
  { id: 'upc', label: 'Product ID', kind: 'upc', aliases: ['Product ID', 'Product_ID', 'UPC'] },
  { id: 'part_sku', label: 'SKU', aliases: ['SKU', 'PART SKU', 'Vendor SKU'] },
  { id: 'brand', label: 'Brand' },
  { id: 'line', label: 'Line' },
]

export const INPUT_FIELDS_STORAGE_KEY = 'qc-template-selected-input-fields'
export const SANDBOX_FIELDS_STORAGE_KEY = 'qc-template-sandbox-input-fields'

export function getFieldById(id: string): InputFieldDef | undefined {
  return AVAILABLE_INPUT_FIELDS.find((f) => f.id === id)
}

export function fieldsFromIds(ids: string[]): InputFieldDef[] {
  return ids
    .map((id) => getFieldById(id))
    .filter((f): f is InputFieldDef => Boolean(f))
}

export function loadSavedFieldIds(): string[] {
  try {
    const raw = localStorage.getItem(INPUT_FIELDS_STORAGE_KEY)
    if (!raw) return AVAILABLE_INPUT_FIELDS.map((f) => f.id)
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return AVAILABLE_INPUT_FIELDS.map((f) => f.id)
    const valid = parsed.filter(
      (id): id is string => typeof id === 'string' && Boolean(getFieldById(id)),
    )
    return valid.length > 0 ? valid : AVAILABLE_INPUT_FIELDS.map((f) => f.id)
  } catch {
    return AVAILABLE_INPUT_FIELDS.map((f) => f.id)
  }
}

export function saveFieldIds(ids: string[]): void {
  localStorage.setItem(INPUT_FIELDS_STORAGE_KEY, JSON.stringify(ids))
}

export function loadSandboxFieldIds(): string[] {
  try {
    const raw = localStorage.getItem(SANDBOX_FIELDS_STORAGE_KEY)
    if (!raw) return loadSavedFieldIds()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return loadSavedFieldIds()
    const valid = parsed.filter(
      (id): id is string => typeof id === 'string' && Boolean(getFieldById(id)),
    )
    return valid.length > 0 ? valid : loadSavedFieldIds()
  } catch {
    return loadSavedFieldIds()
  }
}

export function saveSandboxFieldIds(ids: string[]): void {
  localStorage.setItem(SANDBOX_FIELDS_STORAGE_KEY, JSON.stringify(ids))
}

export function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_]+/g, ' ')
}
