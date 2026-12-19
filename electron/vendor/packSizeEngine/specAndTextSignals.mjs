/**
 * Secondary vendor pack-size signal extractors from Specifications, Title, and Description.
 * Includes aggressive false-positive masking so dimensions, TPI, dust holes, weights, and
 * model numbers are never mistaken for pack counts.
 */

import { classifyUnitCode } from './unitDictionary.mjs'

const MAX_SANE_PACK = 10000

function clean(value) {
  if (typeof value === 'string') return value.trim()
  if (value == null) return ''
  return String(value).trim()
}

function parseSaneCount(raw) {
  const n = Number(String(raw ?? '').replace(/,/g, ''))
  if (!Number.isFinite(n) || n <= 0 || n > MAX_SANE_PACK) return null
  return Number.isInteger(n) ? n : null
}

/**
 * Strip non-pack numeric patterns (dimensions, TPI, grit, gauge, dust holes, weights, models).
 * @param {string} text
 */
export function maskVendorFalsePositives(text) {
  return clean(text)
    // Fractions and inch/mm/ft/oz/lb dimensions: "4-1/2 in", "5 in dia", "3-5/8\"", "0.80 lb"
    .replace(/\b\d+(?:-\d+\/\d+|\.\d+|\/\d+)?\s*(?:"|''|in\.?|inch(?:es)?|ft\.?|feet|foot|yd\.?|yards?|mm|cm|m\b|oz\.?|fl\.?\s*oz\.?|lb\.?|lbs\.?|kg|g\b|ml|gal\.?|qt\.?|pt\.?)\b/gi, ' ')
    // TPI / teeth / grit / gauge / holes / flutes / points / ply / speeds / volts / amps / watts
    .replace(/\b\d+(?:\s*-\s*\d+)?\s*(?:tpi|teeth|tooth|grit|ga\.?|gauge|dust\s+holes?|holes?|flutes?|pt\.?|point|ply|speed|volt|volts|v\b|amp|amps|a\b|watt|watts|w\b|hp|rpm|psi|gpm|cfm|awg|deg|degree|degrees|°)\b/gi, ' ')
    // "Model 333", "Series 5", "No. 4", "#10", "3-in-1"
    .replace(/\b(?:model|mod\.?|series|type|grade|class|size|no\.?|part|item|cat\.?|#)\s*[a-z0-9-]*\d+[a-z0-9-]*/gi, ' ')
    .replace(/\b\d+\s*-\s*in\s*-\s*\d+\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Parse semicolon-delimited vendor specifications into a lowercase key -> value map.
 * @param {string | Record<string, string>} specifications
 */
export function parseSpecMap(specifications) {
  if (specifications && typeof specifications === 'object' && !Array.isArray(specifications)) {
    const out = {}
    for (const [k, v] of Object.entries(specifications)) {
      const key = clean(k).toLowerCase()
      const val = clean(v)
      if (key && val) out[key] = val
    }
    return out
  }
  const map = {}
  const text = clean(specifications)
  if (!text) return map
  for (const part of text.split(';')) {
    const idx = part.indexOf(':')
    if (idx <= 0) continue
    const name = part.slice(0, idx).trim().toLowerCase()
    const value = part.slice(idx + 1).trim()
    if (name && value) map[name] = value
  }
  return map
}

const SPEC_QUANTITY_KEYS = [
  'quantity',
  'package quantity',
  'pack quantity',
  'pieces per pack',
  'units per pack',
  'items per pack',
  'case quantity',
  'standard pack',
  'pack size',
  'qty',
]

/**
 * Extract pack count from vendor Specifications tab (e.g. "Quantity: 5 per pack", "Quantity: 5 EA / PK").
 * @param {string | Record<string, string>} specifications
 * @returns {{ count: number, confidence: number, method: string, raw: string, innerUnit?: string } | null}
 */
export function extractSpecPackSignal(specifications) {
  const map = parseSpecMap(specifications)
  for (const key of SPEC_QUANTITY_KEYS) {
    const raw = map[key]
    if (!raw) continue

    // Pattern 1: "<N> <unit1> / <unit2>" e.g. "5 EA / PK", "12 EA / BX"
    const ratioMatch = raw.match(
      /^(\d{1,3}(?:,\d{3})+|\d+)\s+([A-Za-z][A-Za-z0-9]*)\s*\/\s*([A-Za-z][A-Za-z0-9]*)/i,
    )
    if (ratioMatch) {
      const base = parseSaneCount(ratioMatch[1])
      const u1 = classifyUnitCode(ratioMatch[2])
      const u2 = classifyUnitCode(ratioMatch[3])
      if (base != null && u1.category !== 'measurement') {
        const count = u1.category === 'multiplier' ? base * u1.multiplier : base
        return {
          count,
          confidence: 0.88,
          method: `spec:${key}:ratio`,
          raw,
          innerUnit: u2.code || undefined,
        }
      }
    }

    // Pattern 2: "<N> per <container>" e.g. "5 per pack", "1 per box", "10 per card"
    const perMatch = raw.match(
      /^(\d{1,3}(?:,\d{3})+|\d+)\s*(?:pcs?|pieces?|ea|each|items?|blades?|bits?|units?)?\s*(?:per|\/)\s*([A-Za-z]+)/i,
    )
    if (perMatch) {
      const count = parseSaneCount(perMatch[1])
      const container = classifyUnitCode(perMatch[2])
      if (count != null && container.category !== 'measurement') {
        return {
          count,
          confidence: 0.88,
          method: `spec:${key}:per_container`,
          raw,
          innerUnit: container.code || undefined,
        }
      }
    }

    // Pattern 3: "<N> pcs / pieces / pack / box" or bare integer in a Quantity field
    const countMatch = raw.match(
      /^(\d{1,3}(?:,\d{3})+|\d+)\s*(?:pcs?|pieces?|pk|pack|packs|ea|each|ct|count|blades?|bits?|sets?)?$/i,
    )
    if (countMatch) {
      const count = parseSaneCount(countMatch[1])
      if (count != null) {
        return {
          count,
          confidence: 0.85,
          method: `spec:${key}:count`,
          raw,
        }
      }
    }
  }
  return null
}

/**
 * Extract explicit pack-count phrases from vendor Title or Description.
 * @param {string} text
 * @param {'title' | 'description'} source
 * @returns {{ count: number, confidence: number, method: string, raw: string } | null}
 */
export function extractTextPackSignal(text, source) {
  const masked = maskVendorFalsePositives(text)
  if (!masked) return null

  const baseConfidence = source === 'title' ? 0.82 : 0.65

  const patterns = [
    // "Pack of 5", "Box of 10", "Case of 25", "Carton of 12", "Bag of 50", "Card of 5", "Set of 6"
    {
      name: 'container_of_n',
      re: /\b(?:pack|pk|box|bx|case|cs|ca|carton|ct|ctn|bag|card|cd|pkg|package|tube|roll|sleeve|jar|canister|bucket|pail|tray|set|kit)\s+of\s+(\d{1,3}(?:,\d{3})+|\d+)\b/i,
    },
    // "5-Pack", "5 Pack", "5PK", "5-PK", "5-Piece", "5 Pieces", "5 Pcs", "5-Count", "5 Ct"
    {
      name: 'n_pack',
      re: /\b(\d{1,3}(?:,\d{3})+|\d+)\s*[-\s]?(?:pack|packs|pk|piece|pieces|pcs|pc|count|ct)\b/i,
    },
    // "5/PK", "10/BX", "25/CS", "12/CT", "5/CD", "100/BG"
    {
      name: 'n_slash_container',
      re: /\b(\d{1,3}(?:,\d{3})+|\d+)\s*\/\s*(?:pk|pkg|bx|box|cs|ca|case|ct|ctn|cd|card|bg|bag)\b/i,
    },
  ]

  for (const { name, re } of patterns) {
    const match = masked.match(re)
    if (!match) continue
    const count = parseSaneCount(match[1])
    if (count != null) {
      return {
        count,
        confidence: baseConfidence,
        method: `${source}:${name}`,
        raw: match[0],
      }
    }
  }

  return null
}
