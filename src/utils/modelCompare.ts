export type ModelCompareResult = {
  outcome: 'MATCH' | 'MISMATCH' | 'REVIEW'
  reason: string
}

function isBlank(value: string): boolean {
  const v = String(value ?? '').trim()
  return v === '' || v === '—' || v === '---' || v.toLowerCase() === 'n/a'
}

/** Lowercase letters and digits only — drops spaces, hyphens, and symbols. */
export function normalizeModelId(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

export function modelTokens(value: string): string[] {
  return String(value ?? '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

function isMeaningfulModelToken(token: string, amazonBrand: string): boolean {
  if (!token || token.length < 3) return false
  const brandTokens = new Set(modelTokens(amazonBrand))
  if (brandTokens.has(token)) return false
  const brandId = normalizeModelId(amazonBrand)
  if (brandId && token === brandId) return false
  return true
}

/**
 * 1) Compare vendor vs Amazon model with punctuation removed.
 * 2) Else MATCH when a meaningful Amazon model token is in the vendor title.
 */
export function compareModelNumbers(
  vendorModel: string,
  amazonModel: string,
  vendorTitle = '',
  amazonBrand = '',
): ModelCompareResult {
  const vendorId = normalizeModelId(vendorModel)
  const amazonId = normalizeModelId(amazonModel)

  if (vendorId && amazonId && vendorId === amazonId) {
    return { outcome: 'MATCH', reason: 'normalized model' }
  }

  if (isBlank(amazonModel) || !amazonId) {
    return { outcome: 'MISMATCH', reason: 'missing model number' }
  }

  const titleTokens = new Set(modelTokens(vendorTitle))
  const candidates = modelTokens(amazonModel).filter((token) =>
    isMeaningfulModelToken(token, amazonBrand),
  )

  const brandId = normalizeModelId(amazonBrand)
  let amazonCore = amazonId
  if (brandId && amazonCore.startsWith(brandId) && amazonCore.length > brandId.length) {
    amazonCore = amazonCore.slice(brandId.length)
  }
  if (amazonCore.length >= 3 && isMeaningfulModelToken(amazonCore, amazonBrand)) {
    candidates.push(amazonCore)
  }

  for (const token of candidates) {
    if (titleTokens.has(token)) {
      return { outcome: 'MATCH', reason: 'amazon model in vendor title' }
    }
  }

  return { outcome: 'MISMATCH', reason: 'model mismatch' }
}
