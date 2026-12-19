/** Claude Haiku 5.5 — official tiered rates (per million tokens). */

export const HAIKU_PROMPT_TIER_MAX = 100_000

/** Prompts ≤ 100K tokens */
export const HAIKU_INPUT_PER_M_STANDARD = 0.1
export const HAIKU_OUTPUT_PER_M_STANDARD = 0.5

/** Prompts > 100K tokens */
export const HAIKU_INPUT_PER_M_LONG = 0.5
export const HAIKU_OUTPUT_PER_M_LONG = 2.5

export const CLAUDE_HAIKU_MODEL_LABEL = 'Claude Haiku 5.5'

export type ClaudeUsageCall = {
  inputTokens: number
  outputTokens: number
}

function ratesForPromptSize(inputTokens: number) {
  const long = inputTokens > HAIKU_PROMPT_TIER_MAX
  return long
    ? { inputPerM: HAIKU_INPUT_PER_M_LONG, outputPerM: HAIKU_OUTPUT_PER_M_LONG }
    : { inputPerM: HAIKU_INPUT_PER_M_STANDARD, outputPerM: HAIKU_OUTPUT_PER_M_STANDARD }
}

/** Cost for one API call, tiered by that call's prompt (input) token count. */
export function tokenCostUsdForCall(inputTokens: number, outputTokens: number): number {
  const input = Math.max(0, inputTokens)
  const output = Math.max(0, outputTokens)
  const { inputPerM, outputPerM } = ratesForPromptSize(input)
  return (input / 1_000_000) * inputPerM + (output / 1_000_000) * outputPerM
}

/** Sum tiered costs across multiple Claude calls (e.g. title + image per SKU). */
export function tokenCostUsdFromCalls(calls: readonly ClaudeUsageCall[]): number {
  if (calls.length === 0) return 0
  return calls.reduce((sum, call) => sum + tokenCostUsdForCall(call.inputTokens, call.outputTokens), 0)
}

/**
 * QC row / batch cost. Pass `usageCalls` when title and image usage are known separately.
 * Otherwise treats `inputTokens` as a single prompt for tier selection.
 */
export function tokenCostUsd(
  inputTokens: number,
  outputTokens: number,
  usageCalls?: readonly ClaudeUsageCall[],
): number {
  if (usageCalls && usageCalls.length > 0) {
    return tokenCostUsdFromCalls(usageCalls)
  }
  return tokenCostUsdForCall(inputTokens, outputTokens)
}

export function formatUsd(n: number): string {
  if (n < 0.01 && n > 0) return `$${n.toFixed(4)}`
  return `$${n.toFixed(2)}`
}

export const AI_COSTS_SUBTITLE =
  `${CLAUDE_HAIKU_MODEL_LABEL} · ≤100K prompts: $${HAIKU_INPUT_PER_M_STANDARD}/M in · $${HAIKU_OUTPUT_PER_M_STANDARD}/M out · ` +
  `>100K prompts: $${HAIKU_INPUT_PER_M_LONG}/M in · $${HAIKU_OUTPUT_PER_M_LONG}/M out`