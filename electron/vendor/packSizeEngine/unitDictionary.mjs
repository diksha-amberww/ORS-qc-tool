/**
 * Industrial / MRO unit-of-measure dictionary for ORS NASCO vendor pack-size resolution.
 * Zero dependencies, synchronous lookup.
 */

/** Individual / atomic selling units where count = N directly. */
export const ATOMIC_UNITS = new Set([
  'EA', 'EACH', 'PC', 'PCS', 'PIECE', 'PIECES', 'UN', 'UNIT', 'UNITS',
  'BIT', 'BITS', 'BLD', 'BLADE', 'BLADES', 'PAD', 'PADS', 'DSC', 'DISC', 'DISCS',
  'WHL', 'WHEEL', 'WHEELS', 'SH', 'SHT', 'SHEET', 'SHEETS', 'BAR', 'BARS',
  'ROD', 'RODS', 'TIP', 'TIPS', 'CAN', 'CN', 'CANS', 'BTL', 'BT', 'BOTTLE', 'BOTTLES',
  'JAR', 'JARS', 'JUG', 'JUGS', 'PAIL', 'PAILS', 'DRUM', 'DRUMS',
  'CTG', 'CTR', 'CARTRIDGE', 'CARTRIDGES', 'SYR', 'SYRINGE', 'PEN', 'MKR', 'MARKER',
  'GLV', 'GLOVE', 'MSK', 'MASK', 'BOLT', 'NUT', 'SCREW', 'PIN', 'RING',
  'DR', 'DRILL', 'TAP', 'DIE', 'SAW', 'FILE', 'BRUSH', 'BELT', 'SPONGE',
  'WIP', 'WIPE', 'TOWEL', 'TAPE', 'FILTER', 'LAMP', 'BULB', 'FUSE', 'BATT', 'BATTERY',
])

/** Fixed-multiplier count units (e.g., 1 DZ / BX = 12). */
export const FIXED_MULTIPLIER_UNITS = new Map([
  ['DZ', 12],
  ['DOZ', 12],
  ['DOZEN', 12],
  ['GR', 144],
  ['GROSS', 144],
  ['HD', 100],
  ['C', 100],
  ['HUNDRED', 100],
  ['TH', 1000],
  ['THOUSAND', 1000],
])

/** Pair / set / kit units (counted as 1 selling unit unless an explicit inner count applies). */
export const PAIR_OR_SET_UNITS = new Set([
  'PR', 'PAIR', 'PAIRS',
  'ST', 'SET', 'SETS',
  'KT', 'KIT', 'KITS',
])

/** Container / packaging units that hold inner items. */
export const CONTAINER_UNITS = new Set([
  'CD', 'CRD', 'CARD', 'CARDS',
  'CA', 'CS', 'CASE', 'CASES',
  'CT', 'CTN', 'CARTON', 'CARTONS',
  'BX', 'BOX', 'BOXES',
  'PK', 'PKG', 'PACK', 'PACKS', 'PACKAGE',
  'BG', 'BAG', 'BAGS', 'PH', 'POUCH',
  'RL', 'ROL', 'ROLL', 'ROLLS',
  'SP', 'SPL', 'SPOOL', 'SPOOLS',
  'TB', 'TUB', 'TUBE', 'TUBES',
  'SL', 'SLV', 'SLEEVE', 'SLEEVES',
  'TR', 'TRAY', 'TRAYS',
  'DP', 'DSP', 'DISPLAY',
  'BN', 'BDL', 'BUNDLE', 'BUNDLES',
  'CL', 'CLAM', 'CLAMSHELL', 'COIL',
  'SK', 'SACK', 'PL', 'PLT', 'PALLET',
  'JR', 'STRP', 'STRIP', 'BOOK', 'BK', 'PAD',
])

/** Continuous measurement units — numbers before these are dimensions/weights/volumes, NOT pack counts. */
export const MEASUREMENT_UNITS = new Set([
  'FT', 'FEET', 'FOOT', 'IN', 'INCH', 'INCHES', 'YD', 'YDS', 'YARD', 'YARDS',
  'SQFT', 'SQIN', 'SQYD', 'MM', 'CM', 'M', 'METER', 'METERS', 'KM',
  'OZ', 'FLOZ', 'LB', 'LBS', 'KG', 'G', 'GM', 'MG', 'ML', 'L', 'LTR', 'LITER', 'LITERS',
  'GAL', 'GALLON', 'GALLONS', 'QT', 'QUART', 'PT', 'PINT', 'CC', 'CF', 'CY',
  'GA', 'TPI', 'GPM', 'PSI', 'RPM', 'AMP', 'AMPS', 'V', 'VOLT', 'W', 'WATT', 'HP',
])

/**
 * Normalize a raw unit token to uppercase alpha-only/alphanumeric form.
 * @param {string | null | undefined} unit
 */
export function normalizeUnitCode(unit) {
  if (typeof unit !== 'string') return ''
  return unit.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/**
 * Classify a unit code into a semantic role and multiplier.
 * @param {string | null | undefined} rawUnit
 * @returns {{ code: string, category: 'atomic' | 'multiplier' | 'pair_or_set' | 'container' | 'measurement' | 'unknown', multiplier: number }}
 */
export function classifyUnitCode(rawUnit) {
  const code = normalizeUnitCode(rawUnit)
  if (!code) return { code: '', category: 'unknown', multiplier: 1 }

  if (FIXED_MULTIPLIER_UNITS.has(code)) {
    return { code, category: 'multiplier', multiplier: FIXED_MULTIPLIER_UNITS.get(code) }
  }
  if (MEASUREMENT_UNITS.has(code)) {
    return { code, category: 'measurement', multiplier: 1 }
  }
  if (PAIR_OR_SET_UNITS.has(code)) {
    return { code, category: 'pair_or_set', multiplier: 1 }
  }
  if (ATOMIC_UNITS.has(code)) {
    return { code, category: 'atomic', multiplier: 1 }
  }
  if (CONTAINER_UNITS.has(code)) {
    return { code, category: 'container', multiplier: 1 }
  }
  return { code, category: 'unknown', multiplier: 1 }
}
