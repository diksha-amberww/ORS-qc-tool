import assert from 'node:assert/strict'
import test from 'node:test'
import { compareModelNumbers, normalizeModelId } from './modelCompare.mjs'

test('hyphens and spaces are ignored for a direct model match', () => {
  assert.equal(normalizeModelId('B3-3LB'), 'b33lb')
  const result = compareModelNumbers('B3-3LB', 'B33LB')
  assert.equal(result.outcome, 'MATCH')
  assert.equal(result.reason, 'normalized model')
})

test('Amazon model 145 matches when it is a token in the vendor title', () => {
  const result = compareModelNumbers(
    '14604',
    '145',
    '145 16"X3-1/8 MAGNESIUM',
  )
  assert.equal(result.outcome, 'MATCH')
  assert.equal(result.reason, 'amazon model in vendor title')
})

test('brand-prefixed Amazon model MXS66D matches the vendor title token', () => {
  const result = compareModelNumbers(
    'OTHER',
    'Marshalltown - MXS66D',
    'MXS66D 16"X4" FINISHING',
    'Marshalltown',
  )
  assert.equal(result.outcome, 'MATCH')
  assert.equal(result.reason, 'amazon model in vendor title')
})

test('unrelated models with no title token are a mismatch', () => {
  const result = compareModelNumbers('13904', '99999', 'Quicksand Hook and Loop Standard Pad')
  assert.equal(result.outcome, 'MISMATCH')
  assert.equal(result.reason, 'model mismatch')
})

test('brand-prefixed and Unicode-marked Amazon models match vendor model after stripping', () => {
  const r1 = compareModelNumbers('48-00-5021', 'Milwaukee - 48-00-5021', '', 'Milwaukee')
  assert.equal(r1.outcome, 'MATCH')
  assert.equal(r1.reason, 'normalized model')

  const r2 = compareModelNumbers('48-13-5560', 'Milwaukee - \u200e48-13-5560', '', 'Milwaukee')
  assert.equal(r2.outcome, 'MATCH')
  assert.equal(r2.reason, 'normalized model')
})

test('boundary-safe partial model matching passes valid affixes and rejects mid-digit or differing digits', () => {
  assert.equal(compareModelNumbers('58100', 'VGP58100').outcome, 'MATCH')
  assert.equal(compareModelNumbers('13904', '593-13904').outcome, 'MATCH')
  assert.equal(compareModelNumbers('2012', '2012NB').outcome, 'MATCH')
  assert.equal(compareModelNumbers('T123X', 'BOSCH-T123X-5PK').outcome, 'MATCH')

  assert.equal(compareModelNumbers('48-25-1752', '48-25-1751').outcome, 'MISMATCH')
  assert.equal(compareModelNumbers('100', '58100').outcome, 'MISMATCH')
})

test('alt part_number and Amazon title fallback match when primary model_number differs', () => {
  const byAlt = compareModelNumbers('48-25-4621', 'GIDDS2-288401', '', 'Milwaukee', {
    amazonAltModels: ['48-25-4621'],
  })
  assert.equal(byAlt.outcome, 'MATCH')
  assert.equal(byAlt.reason, 'normalized part number')

  const byTitle = compareModelNumbers('48-25-4621', 'GIDDS2-288401', '', 'Milwaukee', {
    amazonTitle: 'Milwaukee 48-25-4621 4-5/8-Inch Bit',
  })
  assert.equal(byTitle.outcome, 'MATCH')
  assert.equal(byTitle.reason, 'vendor model in amazon title')

  const shortNumericNoFalseMatch = compareModelNumbers('333', '99999', '', 'PORTER-CABLE', {
    amazonTitle: 'PORTER-CABLE Pad for Model 333 Sander',
  })
  assert.equal(shortNumericNoFalseMatch.outcome, 'MISMATCH')
})
