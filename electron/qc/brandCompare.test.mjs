import assert from 'node:assert/strict'
import test from 'node:test'
import { compareBrandNames } from './brandCompare.mjs'

const pairs = [
  { vendorBrand: 'bosch power tools', amazonBrand: 'bosch' },
  { vendorBrand: 'makita corp', amazonBrand: 'Makita' },
]

test('exact same name after lowercase and trim is MATCH', () => {
  const result = compareBrandNames('  Southwire ', 'SOUTHWIRE', pairs)
  assert.equal(result.outcome, 'MATCH')
  assert.equal(result.reason, 'exact same name')
})

test('DEWALT vs DeWalt is MATCH', () => {
  const result = compareBrandNames('DEWALT', 'DeWalt', [])
  assert.equal(result.outcome, 'MATCH')
  assert.equal(result.reason, 'exact same name')
})

test('Milwaukee vs MILWAUKEE is MATCH', () => {
  const result = compareBrandNames('Milwaukee', 'MILWAUKEE', [])
  assert.equal(result.outcome, 'MATCH')
  assert.equal(result.reason, 'exact same name')
})

test('PORTER CABLE vs PORTER-CABLE is MATCH', () => {
  const result = compareBrandNames('PORTER CABLE', 'PORTER-CABLE', [])
  assert.equal(result.outcome, 'MATCH')
  assert.equal(result.reason, 'exact same name')
})

test('BLACK & DECKER vs BLACK-DECKER is MATCH', () => {
  const result = compareBrandNames('BLACK & DECKER', 'BLACK-DECKER', [])
  assert.equal(result.outcome, 'MATCH')
  assert.equal(result.reason, 'exact same name')
})

test('saved vendor/Amazon pair is MATCH', () => {
  const result = compareBrandNames('Bosch Power Tools', 'bosch', pairs)
  assert.equal(result.outcome, 'MATCH')
  assert.equal(result.reason, 'saved brand pair')
})

test('different brands with no saved pair are a mismatch', () => {
  const result = compareBrandNames('Southwire', 'Acme', pairs)
  assert.equal(result.outcome, 'MISMATCH')
  assert.equal(result.reason, 'different brand names')
})

test('Gilmour registered mark matches Gilmour', () => {
  const result = compareBrandNames('Gilmour®', 'Gilmour', [])
  assert.equal(result.outcome, 'MATCH')
})

test('Gilmour vs Fiskars is a mismatch', () => {
  const result = compareBrandNames('Gilmour', 'Fiskars', [])
  assert.equal(result.outcome, 'MISMATCH')
})

test('missing brand uses missing brand name reason', () => {
  const result = compareBrandNames('', 'Acme', pairs)
  assert.equal(result.outcome, 'REVIEW')
  assert.equal(result.reason, 'missing brand name')
})

test('Crescent sub-brand with symbols matches Amazon core brand', () => {
  for (const [vendor, amazon] of [
    ['Crescent/Nicholson®', 'Nicholson'],
    ['Crescent/Wiss®', 'Wiss'],
    ['Crescent Lufkin®', 'Lufkin'],
  ]) {
    const result = compareBrandNames(vendor, amazon, [])
    assert.equal(result.outcome, 'MATCH', `${vendor} vs ${amazon}`)
    assert.equal(result.reason, 'exact same name')
  }
})

test('1-keyword brand match passes when sharing a core brand keyword', () => {
  for (const [vendor, amazon] of [
    ['Bosch Power Tools', 'Bosch'],
    ['Milwaukee® Tool', 'Milwaukee'],
    ["MILWAUKEE'S Tool", 'Milwaukee'],
    ['3M Safety', '3M'],
    ['Stanley Black & Decker', 'Decker'],
  ]) {
    const result = compareBrandNames(vendor, amazon, [])
    assert.equal(result.outcome, 'MATCH', `${vendor} vs ${amazon}`)
  }
})

test('partial-keyword brand match passes for compound or affixed brands', () => {
  for (const [vendor, amazon] of [
    ['Irwin®', 'IRWINQUICK-GRIP'],
    ['3M', '3MCompany'],
    ['CRC', 'CRCIndustries'],
  ]) {
    const result = compareBrandNames(vendor, amazon, [])
    assert.equal(result.outcome, 'MATCH', `${vendor} vs ${amazon}`)
    assert.equal(result.reason, 'partial brand match')
  }
})

test('generic stopwords alone do not cause false brand matches', () => {
  for (const [vendor, amazon] of [
    ['Milwaukee® Tool', 'Klein Tools'],
    ['Bosch Power Tools', 'Ridgid Power Tools'],
  ]) {
    const result = compareBrandNames(vendor, amazon, [])
    assert.equal(result.outcome, 'MISMATCH', `${vendor} vs ${amazon}`)
    assert.equal(result.reason, 'different brand names')
  }
})
