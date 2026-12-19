import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveVendorPackSize } from './index.mjs'

test('resolves all real ORS NASCO export rows accurately', () => {
  // B0000222YL (593-13904): 1 EA / EA + Quantity: 1 per box -> 1
  const pad = resolveVendorPackSize({
    standardPack: '1 EA / EA',
    unitOfMeasure: 'EA',
    specifications: 'Country of Origin: United States; Dia. [Nom]: 5 in; For Model: 333; Quantity: 1 per box; Wt.: 0.80 lb',
    title: 'Quicksand™ Hook and Loop Standard Pad, 5 in dia, Screw Mount, Includes 5 Dust Holes',
  })
  assert.equal(pad.packSize, '1')

  // B0000223FR (114-T123X): 5 EA / CD -> 5
  const t123x = resolveVendorPackSize({
    standardPack: '5 EA / CD',
    unitOfMeasure: 'CD',
    specifications: 'Length [Nom]: 4 in; Quantity: 5 per pack; Teeth Per Inch: 10-24',
    title: 'Progressor Series T123X Jigsaw Blade for Metal, 4 in, 10-24 TPI',
  })
  assert.equal(t123x.packSize, '5')

  // B0000223FW (114-T234X): 25 EA / CA -> 25 (must NOT be downgraded)
  const t234x = resolveVendorPackSize({
    standardPack: '25 EA / CA',
    unitOfMeasure: 'CA',
    specifications: 'Country of Origin: Switzerland',
    title: '4-1/2" PROGRESSOR HCS BOSCH SHANK JIGSA',
  })
  assert.equal(t234x.packSize, '25')

  // B0000223FX (114-T101A): 1 EA / EA BUT Specifications says "Quantity: 5 per pack" -> 5!
  const t101a = resolveVendorPackSize({
    standardPack: '1 EA / EA',
    unitOfMeasure: 'EA',
    specifications: 'Cutting Length [Nom]: 4 in; Length [Nom]: 4 in; Quantity: 5 per pack; Teeth Per Inch: 14',
    title: 'HSS Jigsaw Blades, 4 in, 14 TPI',
  })
  assert.equal(t101a.packSize, '5')

  // B0000223FY (114-T118A): 5 EA / CD + Quantity: 5 EA / PK -> 5
  const t118a = resolveVendorPackSize({
    standardPack: '5 EA / CD',
    unitOfMeasure: 'CD',
    specifications: 'Length [Nom]: 3-5/8 in; Quantity: 5 EA / PK; Teeth Per Inch: 17-24',
    title: 'HSS Jigsaw Blade, 3-5/8 in, 17-24 TPI',
  })
  assert.equal(t118a.packSize, '5')
})

test('interprets fixed-multiplier units (DZ, GR, HD)', () => {
  assert.equal(resolveVendorPackSize({ standardPack: '1 DZ / BX' }).packSize, '12')
  assert.equal(resolveVendorPackSize({ standardPack: '2 DZ / CS' }).packSize, '24')
  assert.equal(resolveVendorPackSize({ standardPack: '1 GR / CT' }).packSize, '144')
})

test('guards against measurement units (FT/RL, OZ/CN, LB/BX) being treated as pack count', () => {
  assert.equal(resolveVendorPackSize({ standardPack: '25 FT / RL' }).packSize, '1')
  assert.equal(resolveVendorPackSize({ standardPack: '100 FT / SP' }).packSize, '1')
  assert.equal(resolveVendorPackSize({ standardPack: '16 OZ / CN' }).packSize, '1')
  assert.equal(resolveVendorPackSize({ standardPack: '5 LB / BX' }).packSize, '1')
})

test('multiplies nested container packs when inner spec quantity is present', () => {
  const nested = resolveVendorPackSize({
    standardPack: '10 PK / CS',
    specifications: 'Quantity: 5 per pack',
  })
  assert.equal(nested.packSize, '50')

  const containerOnly = resolveVendorPackSize({
    standardPack: '12 BX / CT',
  })
  assert.equal(containerOnly.packSize, '12')
})

test('masks false positives in title and description (dimensions, dust holes, TPI, models)', () => {
  const res = resolveVendorPackSize({
    standardPack: '1 EA / EA',
    title: 'Standard Pad, 5 in dia, Model 333, Includes 5 Dust Holes, 10-24 TPI, 4-1/2" Blade',
    description: 'Weighs 0.80 lb, 120V 15A motor, 3-in-1 design.',
  })
  assert.equal(res.packSize, '1')
})

test('extracts explicit title pack phrases when standard pack is generic 1 EA / EA', () => {
  assert.equal(
    resolveVendorPackSize({
      standardPack: '1 EA / EA',
      title: 'Bosch T101A Jigsaw Blade (5-Pack), 4 in',
    }).packSize,
    '5',
  )
  assert.equal(
    resolveVendorPackSize({
      standardPack: '1 EA / EA',
      title: 'Industrial Cutting Disc, Box of 25',
    }).packSize,
    '25',
  )
})

test('never returns empty or non-numeric pack size (no MANUAL_REVIEW fallback)', () => {
  assert.equal(resolveVendorPackSize({}).packSize, '1')
  assert.equal(resolveVendorPackSize({ standardPack: 'unparseable text' }).packSize, '1')
  assert.equal(resolveVendorPackSize({ standardPack: '' }).packSize, '1')
})
