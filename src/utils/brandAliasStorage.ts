import type { BrandAlias } from '../types/brandAlias'
import { normalizeBrandName } from './brandCompanyMatch'

export const BRAND_ALIASES_STORAGE_KEY = 'grand_qc_brand_aliases'

function newId(): string {
  return `ba_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`
}

function normalizeKey(value: string): string {
  return normalizeBrandName(value)
}

function normalizeRow(raw: Partial<BrandAlias> & Record<string, unknown>): BrandAlias | null {
  const amazonBrand = String(raw.amazonBrand ?? '').trim()
  const vendorBrand = String(raw.vendorBrand ?? '').trim()
  if (amazonBrand && vendorBrand) {
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : newId()
    return { id, amazonBrand, vendorBrand }
  }
  return null
}

/**
 * Dedupes Brand Filter rows. Normalized-equal pairs (PORTER CABLE / PORTER-CABLE)
 * are kept once so QC auto-save can record display variants.
 */
export function normalizeBrandAliases(raw: unknown): BrandAlias[] {
  if (!Array.isArray(raw)) return []
  const out: BrandAlias[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const row = normalizeRow(item as Partial<BrandAlias> & Record<string, unknown>)
    if (!row) continue
    const vendorKey = normalizeKey(row.vendorBrand)
    const amazonKey = normalizeKey(row.amazonBrand)
    if (!vendorKey || !amazonKey) continue
    const key =
      vendorKey === amazonKey ? `same:${vendorKey}` : `${vendorKey}\0${amazonKey}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(row)
  }
  return out
}

export function loadBrandAliases(): BrandAlias[] {
  try {
    const stored = localStorage.getItem(BRAND_ALIASES_STORAGE_KEY)
    if (!stored) return []
    return normalizeBrandAliases(JSON.parse(stored) as unknown)
  } catch {
    return []
  }
}

export function saveBrandAliases(aliases: BrandAlias[]): void {
  const normalized = normalizeBrandAliases(aliases)
  localStorage.setItem(BRAND_ALIASES_STORAGE_KEY, JSON.stringify(normalized))
}

export function createEmptyBrandAliasRow(): BrandAlias {
  return { id: newId(), amazonBrand: '', vendorBrand: '' }
}

export function isDuplicateBrandPair(
  vendorBrand: string,
  amazonBrand: string,
  aliases: readonly BrandAlias[],
): boolean {
  const vendor = normalizeKey(vendorBrand)
  const amazon = normalizeKey(amazonBrand)
  if (!vendor || !amazon) return false
  if (vendor === amazon) {
    return aliases.some(
      (row) =>
        normalizeKey(row.vendorBrand) === vendor && normalizeKey(row.amazonBrand) === amazon,
    )
  }
  return aliases.some(
    (row) => normalizeKey(row.vendorBrand) === vendor && normalizeKey(row.amazonBrand) === amazon,
  )
}
