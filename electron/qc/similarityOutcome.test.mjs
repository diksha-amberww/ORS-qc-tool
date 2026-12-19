import assert from 'node:assert/strict'
import test from 'node:test'
import { outcomeFromSimilarityScore } from './similarityOutcome.mjs'

test('score at or above the threshold is MATCH', () => {
  assert.equal(outcomeFromSimilarityScore(70, 70), 'MATCH')
  assert.equal(outcomeFromSimilarityScore(100, 70), 'MATCH')
})

test('score in the 65% band is REVIEW', () => {
  assert.equal(outcomeFromSimilarityScore(46, 70), 'REVIEW')
  assert.equal(outcomeFromSimilarityScore(69, 70), 'REVIEW')
})

test('score below the review band is MISMATCH', () => {
  assert.equal(outcomeFromSimilarityScore(45, 70), 'MISMATCH')
  assert.equal(outcomeFromSimilarityScore(1, 70), 'MISMATCH')
})

test('non-numeric score needs review', () => {
  assert.equal(outcomeFromSimilarityScore(Number.NaN, 70), 'REVIEW')
})
