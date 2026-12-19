import assert from 'node:assert/strict'
import test from 'node:test'
import { outcomeFromSimilarityScore } from './similarityOutcome.mjs'

test('score at or above the threshold is MATCH', () => {
  assert.equal(outcomeFromSimilarityScore(70, 70), 'MATCH')
  assert.equal(outcomeFromSimilarityScore(100, 70), 'MATCH')
  assert.equal(outcomeFromSimilarityScore(60, 60), 'MATCH')
})

test('any numeric score below the threshold is strictly MISMATCH (NO)', () => {
  assert.equal(outcomeFromSimilarityScore(69, 70), 'MISMATCH')
  assert.equal(outcomeFromSimilarityScore(46, 70), 'MISMATCH')
  assert.equal(outcomeFromSimilarityScore(55, 60), 'MISMATCH')
  assert.equal(outcomeFromSimilarityScore(45, 60), 'MISMATCH')
  assert.equal(outcomeFromSimilarityScore(1, 70), 'MISMATCH')
})

test('non-numeric score needs review', () => {
  assert.equal(outcomeFromSimilarityScore(Number.NaN, 70), 'REVIEW')
})
