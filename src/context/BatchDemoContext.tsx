import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { SAMPLE_BATCH, type SampleQcRow } from '../data/sampleBatch'

type BatchDemoContextValue = {
  total: number
  completed: SampleQcRow[]
  running: boolean
  start: () => void
  reset: () => void
}

const BatchDemoContext = createContext<BatchDemoContextValue | null>(null)

const TICK_MS = 650

export function BatchDemoProvider({ children }: { children: ReactNode }) {
  const [completed, setCompleted] = useState<SampleQcRow[]>([])
  const [running, setRunning] = useState(false)
  const total = SAMPLE_BATCH.length

  const reset = useCallback(() => {
    setCompleted([])
    setRunning(false)
  }, [])

  const start = useCallback(() => {
    setCompleted([])
    setRunning(true)
  }, [])

  useEffect(() => {
    if (!running) return
    if (completed.length >= total) {
      setRunning(false)
      return
    }
    const timer = window.setTimeout(() => {
      setCompleted((prev) => [...prev, SAMPLE_BATCH[prev.length]])
    }, TICK_MS)
    return () => window.clearTimeout(timer)
  }, [running, completed.length, total])

  useEffect(() => {
    start()
  }, [start])

  const value = useMemo(
    () => ({ total, completed, running, start, reset }),
    [total, completed, running, start, reset],
  )

  return <BatchDemoContext.Provider value={value}>{children}</BatchDemoContext.Provider>
}

export function useBatchDemo() {
  const ctx = useContext(BatchDemoContext)
  if (!ctx) throw new Error('useBatchDemo must be used within BatchDemoProvider')
  return ctx
}
