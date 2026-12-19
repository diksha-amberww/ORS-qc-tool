import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  HAIKU_PROMPT_TIER_MAX,
  tokenCostUsd,
  tokenCostUsdForCall,
  tokenCostUsdFromCalls,
} from './aiPricing.ts'

describe('tokenCostUsdForCall', () => {
  it('uses standard tier at exactly 100K prompt tokens', () => {
    const cost = tokenCostUsdForCall(HAIKU_PROMPT_TIER_MAX, 1_000)
    const expected =
      (HAIKU_PROMPT_TIER_MAX / 1_000_000) * 0.1 + (1_000 / 1_000_000) * 0.5
    assert.equal(cost, expected)
  })

  it('uses long-context tier when prompt exceeds 100K', () => {
    const input = HAIKU_PROMPT_TIER_MAX + 1
    const cost = tokenCostUsdForCall(input, 500)
    const expected = (input / 1_000_000) * 0.5 + (500 / 1_000_000) * 2.5
    assert.equal(cost, expected)
  })
})

describe('tokenCostUsdFromCalls', () => {
  it('tiers each call independently (title + image)', () => {
    const cost = tokenCostUsdFromCalls([
      { inputTokens: 800, outputTokens: 40 },
      { inputTokens: 12_000, outputTokens: 60 },
    ])
    const expected =
      tokenCostUsdForCall(800, 40) + tokenCostUsdForCall(12_000, 60)
    assert.equal(cost, expected)
  })
})

describe('tokenCostUsd', () => {
  it('prefers usageCalls when provided', () => {
    const viaCalls = tokenCostUsd(99_999, 9_999, [
      { inputTokens: 50, outputTokens: 10 },
      { inputTokens: 99_949, outputTokens: 9_989 },
    ])
    const expected = tokenCostUsdFromCalls([
      { inputTokens: 50, outputTokens: 10 },
      { inputTokens: 99_949, outputTokens: 9_989 },
    ])
    assert.equal(viaCalls, expected)
  })
})