/**
 * ============================================================================
 *  ORS NASCO VENDOR PACK SIZE ENGINE
 * ============================================================================
 *
 *  Standalone, zero-dependency, synchronous vendor pack-size resolver.
 *  Interprets industrial/MRO UOM codes (EA, CD, CA, CT, BX, PK, CS, DZ, GR,
 *  PR, FT, RL, etc.), cross-checks Specifications and Title when Standard Pack
 *  is generic (e.g. "1 EA / EA") or nested (e.g. "10 PK / CS"), guards against
 *  measurement false positives (e.g. "25 FT / RL"), and ALWAYS returns a clean
 *  positive numeric packSize string (never blank, never triggers MANUAL_REVIEW).
 */

import { classifyUnitCode, normalizeUnitCode } from './unitDictionary.mjs'
import { extractSpecPackSignal, extractTextPackSignal } from './specAndTextSignals.mjs'

function clean(value) {
  if (typeof value === 'string') return value.trim()
  if (value == null) return ''
  return String(value).trim()
}

function formatNumber(n) {
  if (!Number.isFinite(n) || n <= 0) return '1'
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(4)))
}

/**
 * Parse a raw standard-pack string like "Standard Pack: 5 EA / CD" or "25 EA / CA".
 * @param {string} raw
 */
export function parseRawStandardPack(raw) {
  const standardPack = clean(raw)
  if (!standardPack) return null

  const body = standardPack.replace(/\s+/g, ' ').replace(/^standard\s+pack\s*:\s*/i, '').trim()
  const match = body.match(
    /^(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s+([A-Za-z][A-Za-z0-9]*)\s*\/\s*([A-Za-z][A-Za-z0-9]*)$/,
  )
  if (!match) return null

  const numStr = `${match[1].replace(/,/g, '')}${match[2] || ''}`
  const qty = Number(numStr)
  if (!Number.isFinite(qty) || qty <= 0) return null

  return {
    qty,
    qtyStr: numStr,
    packUnit: classifyUnitCode(match[3]),
    perUnit: classifyUnitCode(match[4]),
    standardPack,
  }
}

/**
 * Try extracting a fallback conversion factor from price.unitConversions when
 * standardPack was not populated.
 * @param {object | null | undefined} price
 * @param {string} unitOfMeasure
 */
function extractPriceConversionSignal(price, unitOfMeasure) {
  if (!price || typeof price !== 'object') return null
  const conversions = Array.isArray(price.unitConversions) ? price.unitConversions : []
  if (conversions.length === 0) return null

  const sellUnit = normalizeUnitCode(price.unitSellForPrice || unitOfMeasure)
  const wholeUnit = classifyUnitCode(price.wholeUnit)
  const row =
    conversions.find((c) => normalizeUnitCode(c?.units) === sellUnit) ??
    conversions[0]
  const factor = Number(row?.unitConversion)
  if (!Number.isFinite(factor) || factor <= 0) return null

  if (wholeUnit.category === 'measurement') {
    return { count: 1, confidence: 0.78, method: 'price_conversion:measurement_guard', unitCategory: 'measurement' }
  }
  const count = wholeUnit.category === 'multiplier' ? factor * wholeUnit.multiplier : factor
  return {
    count,
    confidence: count > 1 ? 0.86 : 0.58,
    method: 'price_conversion',
    unitCategory: wholeUnit.category,
  }
}

/**
 * Resolve the most probable numeric vendor pack size from all available scraped signals.
 * Guaranteed to return a positive numeric `packSize` string (never empty).
 *
 * @param {{
 *   standardPack?: string,
 *   pack_unit?: string,
 *   per_unit?: string,
 *   unitOfMeasure?: string,
 *   specifications?: string | Record<string, string>,
 *   title?: string,
 *   description?: string,
 *   price?: object | null,
 * }} input
 */
export function resolveVendorPackSize(input = {}) {
  const signals = []
  const specSignal = extractSpecPackSignal(input.specifications)
  const titleSignal = extractTextPackSignal(input.title, 'title')
  const descSignal = extractTextPackSignal(input.description, 'description')

  const rawStd =
    clean(input.standardPack) ||
    (clean(input.pack_unit) && clean(input.per_unit) ? `1 ${clean(input.pack_unit)} / ${clean(input.per_unit)}` : '')
  const parsedStd = parseRawStandardPack(rawStd)

  let unitCategory = 'unknown'

  if (parsedStd) {
    const { qty, packUnit, perUnit } = parsedStd
    unitCategory = packUnit.category

    // 1. Measurement guard: e.g. "25 FT / RL", "16 OZ / CN", "5 LB / BX" -> 1 selling container
    if (packUnit.category === 'measurement') {
      signals.push({
        count: 1,
        confidence: 0.9,
        method: `standard_pack:measurement_guard:${packUnit.code}/${perUnit.code}`,
      })
    }
    // 2. Fixed-multiplier unit: e.g. "1 DZ / BX" -> 12, "2 DZ / CS" -> 24, "1 GR / BX" -> 144
    else if (packUnit.category === 'multiplier') {
      signals.push({
        count: qty * packUnit.multiplier,
        confidence: 0.95,
        method: `standard_pack:multiplier:${packUnit.code}/${perUnit.code}`,
      })
    }
    // 3. Clear multi-pack of atomic / pair / unknown units: e.g. "5 EA / CD" -> 5, "25 EA / CA" -> 25
    else if (qty > 1 && packUnit.category !== 'container') {
      signals.push({
        count: qty,
        confidence: 0.95,
        method: `standard_pack:multi:${packUnit.code}/${perUnit.code}`,
      })
    }
    // 4. Nested container pack: e.g. "10 PK / CS" + spec "Quantity: 5 per pack" -> 50
    else if (qty > 1 && packUnit.category === 'container') {
      if (specSignal && specSignal.count > 1 && specSignal.count !== qty) {
        signals.push({
          count: qty * specSignal.count,
          confidence: 0.92,
          method: `standard_pack:nested_container:${packUnit.code}/${perUnit.code}*spec`,
        })
      } else {
        signals.push({
          count: qty,
          confidence: 0.8,
          method: `standard_pack:container:${packUnit.code}/${perUnit.code}`,
        })
      }
    }
    // 5. Generic single selling unit ("1 EA / EA", "1 BX / BX", "1 PR / EA", etc.):
    //    baseline 0.60 so an explicit Spec ("Quantity: 5 per pack", 0.88) or Title ("5-Pack", 0.82)
    //    can override when ORS NASCO sells a multi-pack as "1 EA / EA".
    else {
      signals.push({
        count: qty,
        confidence: 0.6,
        method: `standard_pack:single:${packUnit.code}/${perUnit.code}`,
      })
    }
  } else {
    const convSignal = extractPriceConversionSignal(input.price, input.unitOfMeasure)
    if (convSignal) {
      unitCategory = convSignal.unitCategory
      signals.push(convSignal)
    }
  }

  if (specSignal) {
    signals.push({
      count: specSignal.count,
      confidence: specSignal.confidence,
      method: specSignal.method,
    })
  }
  if (titleSignal) {
    signals.push({
      count: titleSignal.count,
      confidence: titleSignal.confidence,
      method: titleSignal.method,
    })
  }
  if (descSignal) {
    signals.push({
      count: descSignal.count,
      confidence: descSignal.confidence,
      method: descSignal.method,
    })
  }

  // Pick the highest-confidence signal (stable tie-break preserves earlier higher-priority signal).
  if (signals.length > 0) {
    let best = signals[0]
    for (let i = 1; i < signals.length; i++) {
      if (signals[i].confidence > best.confidence) {
        best = signals[i]
      }
    }
    return {
      packSize: formatNumber(best.count),
      confidence: best.confidence,
      method: best.method,
      unitCategory,
      signals,
    }
  }

  // Guaranteed numeric fallback — never blank, never MANUAL_REVIEW.
  return {
    packSize: '1',
    confidence: 0.3,
    method: 'default_single',
    unitCategory,
    signals,
  }
}
