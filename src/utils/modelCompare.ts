export type ModelCompareResult = {
  outcome: 'MATCH' | 'MISMATCH' | 'REVIEW'
  reason: string
}

export type ModelCompareExtras = {
  amazonTitle?: string
  vendorBrand?: string
  amazonAltModels?: readonly string[]
}

const INVISIBLE_MARKS_RE = /[\u200B-\u200F\u202A-\u202E\uFEFF]/g
const GENERIC_MODEL_BRAND_STOPWORDS = new Set([
  'tool',
  'tools',
  'power',
  'electric',
  'corp',
  'inc',
  'llc',
  'co',
])

function cleanModelText(value: string): string {
  return String(value ?? '').normalize('NFKC').replace(INVISIBLE_MARKS_RE, '').trim()
}

function isBlank(value: string): boolean {
  const v = cleanModelText(value)
  return v === '' || v === '—' || v === '---' || v.toLowerCase() === 'n/a'
}

/** Lowercase letters and digits only — drops spaces, hyphens, and symbols. */
export function normalizeModelId(value: string): string {
  return cleanModelText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

export function modelTokens(value: string): string[] {
  return cleanModelText(value)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

function brandStripTokens(brands: string[]): string[] {
  const out: string[] = []
  for (const brand of brands) {
    for (const tok of modelTokens(brand)) {
      if (tok.length >= 2 && !GENERIC_MODEL_BRAND_STOPWORDS.has(tok)) {
        out.push(tok)
      }
    }
  }
  return out.sort((a, b) => b.length - a.length)
}

function stripBrandFromModelRaw(rawModel: string, ...brands: string[]): string {
  let s = cleanModelText(rawModel)
  if (!s) return ''
  const tokens = brandStripTokens(brands)
  let changed = true
  while (changed && tokens.length > 0) {
    changed = false
    for (const tok of tokens) {
      const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const leadRe = new RegExp(`^${escaped}(?:\\s*[-/:|,]+\\s*|\\s+)(.+)$`, 'i')
      const leadMatch = leadRe.exec(s)
      if (leadMatch && normalizeModelId(leadMatch[1]).length >= 2) {
        s = leadMatch[1].trim()
        changed = true
        break
      }
      const trailRe = new RegExp(`^(.+?)(?:\\s*[-/:|,]+\\s*|\\s+)${escaped}$`, 'i')
      const trailMatch = trailRe.exec(s)
      if (trailMatch && normalizeModelId(trailMatch[1]).length >= 2) {
        s = trailMatch[1].trim()
        changed = true
        break
      }
    }
  }
  return s
}

function isDigitChar(ch: string): boolean {
  return ch >= '0' && ch <= '9'
}

export function hasBoundarySafeContainment(shorterNorm: string, longerRaw: string): boolean {
  if (!shorterNorm || shorterNorm.length < 3) return false
  const raw = cleanModelText(longerRaw).toLowerCase()
  if (!raw) return false

  let longerNorm = ''
  const hadDelimiterBefore: boolean[] = []
  const hadDelimiterAfter: boolean[] = []
  let pendingDelimiter = false

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) {
      hadDelimiterBefore.push(pendingDelimiter)
      hadDelimiterAfter.push(false)
      longerNorm += ch
      pendingDelimiter = false
    } else {
      pendingDelimiter = true
      if (hadDelimiterAfter.length > 0) {
        hadDelimiterAfter[hadDelimiterAfter.length - 1] = true
      }
    }
  }

  if (longerNorm.length < shorterNorm.length) return false

  let searchFrom = 0
  while (searchFrom <= longerNorm.length - shorterNorm.length) {
    const idx = longerNorm.indexOf(shorterNorm, searchFrom)
    if (idx === -1) break
    const end = idx + shorterNorm.length
    const leftClean =
      idx === 0 ||
      hadDelimiterBefore[idx] ||
      isDigitChar(longerNorm[idx - 1]) !== isDigitChar(shorterNorm[0])
    const rightClean =
      end === longerNorm.length ||
      hadDelimiterAfter[end - 1] ||
      isDigitChar(longerNorm[end]) !== isDigitChar(shorterNorm[shorterNorm.length - 1])

    if (leftClean && rightClean) return true
    searchFrom = idx + 1
  }

  return false
}

function isMeaningfulModelToken(token: string, ...brands: string[]): boolean {
  if (!token || token.length < 3) return false
  for (const brand of brands) {
    const brandTokens = new Set(modelTokens(brand))
    if (brandTokens.has(token)) return false
    const brandId = normalizeModelId(brand)
    if (brandId && token === brandId) return false
  }
  return true
}

function isMeaningfulForAmazonTitle(coreId: string, ...brands: string[]): boolean {
  if (!isMeaningfulModelToken(coreId, ...brands)) return false
  const hasLetter = /[a-z]/.test(coreId)
  const hasDigit = /\d/.test(coreId)
  if (hasLetter && hasDigit) return coreId.length >= 3
  if (!hasLetter && hasDigit) return coreId.length >= 5
  return false
}

/**
 * 1) Compare vendor vs Amazon model (and alt part numbers) with symbols & brand prefixes removed.
 * 2) Else MATCH on boundary-safe partial model containment.
 * 3) Else MATCH when a meaningful model token appears in vendor or Amazon title.
 */
export function compareModelNumbers(
  vendorModel: string,
  amazonModel: string,
  vendorTitle = '',
  amazonBrand = '',
  extras: ModelCompareExtras = {},
): ModelCompareResult {
  const amazonTitle = extras.amazonTitle ?? ''
  const vendorBrand = extras.vendorBrand ?? ''
  const altModels = Array.isArray(extras.amazonAltModels) ? extras.amazonAltModels : []

  const vendorId = normalizeModelId(vendorModel)
  const vendorCoreRaw = stripBrandFromModelRaw(vendorModel, vendorBrand, amazonBrand)
  const vendorCoreId = normalizeModelId(vendorCoreRaw) || vendorId

  const rawCandidates: Array<{ raw: string; isPrimary: boolean }> = []
  const seenCandidates = new Set<string>()
  const addCandidate = (val: string, isPrimary: boolean) => {
    if (isBlank(val)) return
    const cleaned = cleanModelText(val)
    if (!cleaned || seenCandidates.has(cleaned)) return
    seenCandidates.add(cleaned)
    rawCandidates.push({ raw: cleaned, isPrimary })
  }
  addCandidate(amazonModel, true)
  for (const alt of altModels) {
    addCandidate(alt, false)
  }

  const parsedCandidates = rawCandidates
    .map(({ raw, isPrimary }) => {
      const id = normalizeModelId(raw)
      const coreRaw = stripBrandFromModelRaw(raw, amazonBrand, vendorBrand)
      const coreId = normalizeModelId(coreRaw) || id
      return { raw, isPrimary, id, coreRaw, coreId }
    })
    .filter((c) => Boolean(c.id))

  if (vendorId) {
    for (const c of parsedCandidates) {
      if (
        vendorId === c.id ||
        vendorId === c.coreId ||
        vendorCoreId === c.id ||
        vendorCoreId === c.coreId
      ) {
        return { outcome: 'MATCH', reason: c.isPrimary ? 'normalized model' : 'normalized part number' }
      }
    }
  }

  if (vendorCoreId.length >= 3) {
    for (const c of parsedCandidates) {
      if (c.coreId.length < 3) continue
      if (vendorCoreId.length < c.coreId.length && hasBoundarySafeContainment(vendorCoreId, c.coreRaw)) {
        return { outcome: 'MATCH', reason: 'partial model match' }
      }
      if (c.coreId.length < vendorCoreId.length && hasBoundarySafeContainment(c.coreId, vendorCoreRaw)) {
        return { outcome: 'MATCH', reason: 'partial model match' }
      }
    }
  }

  if (isBlank(amazonModel) || !normalizeModelId(amazonModel)) {
    if (vendorCoreId && amazonTitle && isMeaningfulForAmazonTitle(vendorCoreId, amazonBrand, vendorBrand)) {
      if (hasBoundarySafeContainment(vendorCoreId, amazonTitle)) {
        return { outcome: 'MATCH', reason: 'vendor model in amazon title' }
      }
    }
    return { outcome: 'MISMATCH', reason: 'missing model number' }
  }

  const vendorTitleTokens = new Set(modelTokens(vendorTitle))
  const titleCandidates = modelTokens(amazonModel).filter((token) =>
    isMeaningfulModelToken(token, amazonBrand, vendorBrand),
  )

  const brandId = normalizeModelId(amazonBrand)
  const primaryId = normalizeModelId(amazonModel)
  let amazonCore = primaryId
  if (brandId && amazonCore.startsWith(brandId) && amazonCore.length > brandId.length) {
    amazonCore = amazonCore.slice(brandId.length)
  }
  const primaryCoreRaw = stripBrandFromModelRaw(amazonModel, amazonBrand, vendorBrand)
  const primaryCoreId = normalizeModelId(primaryCoreRaw)
  if (primaryCoreId.length >= 3 && isMeaningfulModelToken(primaryCoreId, amazonBrand, vendorBrand)) {
    titleCandidates.push(primaryCoreId)
  }
  if (amazonCore.length >= 3 && isMeaningfulModelToken(amazonCore, amazonBrand, vendorBrand)) {
    titleCandidates.push(amazonCore)
  }

  for (const token of titleCandidates) {
    if (vendorTitleTokens.has(token)) {
      return { outcome: 'MATCH', reason: 'amazon model in vendor title' }
    }
    if (
      (token.length >= 4 || (/[a-z]/.test(token) && /\d/.test(token))) &&
      hasBoundarySafeContainment(token, vendorTitle)
    ) {
      return { outcome: 'MATCH', reason: 'amazon model in vendor title' }
    }
  }

  if (vendorCoreId && amazonTitle && isMeaningfulForAmazonTitle(vendorCoreId, amazonBrand, vendorBrand)) {
    if (hasBoundarySafeContainment(vendorCoreId, amazonTitle)) {
      return { outcome: 'MATCH', reason: 'vendor model in amazon title' }
    }
  }

  return { outcome: 'MISMATCH', reason: 'model mismatch' }
}
