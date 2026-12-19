import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { type ClaudeUsageCall, tokenCostUsd } from '../utils/aiPricing'
import { loadAiUsageTotals, saveAiUsageTotals } from '../utils/aiUsageStorage'

type AiUsageActionsValue = {
  recordUsage: (
    inputTokens: number,
    outputTokens: number,
    usageCalls?: readonly ClaudeUsageCall[],
  ) => void
  resetAllTimeUsage: () => void
}

type AiUsageContextValue = AiUsageActionsValue & {
  allTimeInputTokens: number
  allTimeOutputTokens: number
  allTimeCostUsd: number
}

const AiUsageContext = createContext<AiUsageContextValue | null>(null)
const AiUsageActionsContext = createContext<AiUsageActionsValue | null>(null)

export function AiUsageProvider({ children }: { children: ReactNode }) {
  const [totals, setTotals] = useState(loadAiUsageTotals)

  useEffect(() => {
    saveAiUsageTotals(totals)
  }, [totals])

  const recordUsage = useCallback(
    (inputTokens: number, outputTokens: number, usageCalls?: readonly ClaudeUsageCall[]) => {
      const input = Math.max(0, inputTokens)
      const output = Math.max(0, outputTokens)
      if (input === 0 && output === 0) return
      const deltaCost = tokenCostUsd(input, output, usageCalls)
      setTotals((prev) => ({
        inputTokens: prev.inputTokens + input,
        outputTokens: prev.outputTokens + output,
        costUsd: prev.costUsd + deltaCost,
      }))
    },
    [],
  )

  const resetAllTimeUsage = useCallback(() => {
    setTotals({ inputTokens: 0, outputTokens: 0, costUsd: 0 })
  }, [])

  const actionsValue = useMemo(
    () => ({ recordUsage, resetAllTimeUsage }),
    [recordUsage, resetAllTimeUsage],
  )

  const value = useMemo(
    () => ({
      allTimeInputTokens: totals.inputTokens,
      allTimeOutputTokens: totals.outputTokens,
      allTimeCostUsd: totals.costUsd,
      recordUsage,
      resetAllTimeUsage,
    }),
    [totals, recordUsage, resetAllTimeUsage],
  )

  return (
    <AiUsageActionsContext.Provider value={actionsValue}>
      <AiUsageContext.Provider value={value}>{children}</AiUsageContext.Provider>
    </AiUsageActionsContext.Provider>
  )
}

export function useAiUsage() {
  const ctx = useContext(AiUsageContext)
  if (!ctx) throw new Error('useAiUsage must be used within AiUsageProvider')
  return ctx
}

export function useAiUsageActions() {
  const ctx = useContext(AiUsageActionsContext)
  if (!ctx) throw new Error('useAiUsageActions must be used within AiUsageProvider')
  return ctx
}
