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
