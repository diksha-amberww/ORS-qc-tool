import { tokenCostUsdForCall } from './aiPricing'

export const AI_USAGE_STORAGE_KEY = 'grand_qc_ai_usage_all_time'

export type AiUsageTotals = {
  inputTokens: number
  outputTokens: number
  /** Accumulated tiered USD (preferred over recomputing from token sums). */
  costUsd: number
}

const EMPTY_TOTALS: AiUsageTotals = { inputTokens: 0, outputTokens: 0, costUsd: 0 }

export function loadAiUsageTotals(): AiUsageTotals {
  try {
    const raw = localStorage.getItem(AI_USAGE_STORAGE_KEY)
    if (!raw) return EMPTY_TOTALS
    const parsed = JSON.parse(raw) as Partial<AiUsageTotals>
    const inputTokens = Math.max(0, Number(parsed.inputTokens) || 0)
    const outputTokens = Math.max(0, Number(parsed.outputTokens) || 0)
    const costUsd =
      parsed && typeof parsed === 'object' && 'costUsd' in parsed
        ? Math.max(0, Number(parsed.costUsd) || 0)
        : tokenCostUsdForCall(inputTokens, outputTokens)
    return { inputTokens, outputTokens, costUsd }
  } catch {
    return EMPTY_TOTALS
  }
}

export function saveAiUsageTotals(totals: AiUsageTotals): void {
  localStorage.setItem(AI_USAGE_STORAGE_KEY, JSON.stringify(totals))
}
