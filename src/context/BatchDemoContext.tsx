import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { SAMPLE_BATCH } from '../data/sampleBatch'
import { toQcResult } from '../data/toQcResult'
import { useAiUsage } from './AiUsageContext'
import { useLogs } from './LogsContext'
import { useBrandAliases } from './BrandAliasContext'
import { useSettings } from './SettingsContext'
import { applyQcThresholdsToResult } from '../utils/qcThresholdComparison'
import type { QcProcessStatus, QcResult } from '../types/qc'

type BatchDemoContextValue = {
  total: number
  completed: QcResult[]
  status: QcProcessStatus
  running: boolean
  /** Epoch ms when the current/last QC run started; null if never started. */
  startedAt: number | null
  currentBatchLabel: string | null
  start: () => void
  pause: () => void
  resume: () => void
  stop: () => void
  reset: () => void
}

const BatchDemoContext = createContext<BatchDemoContextValue | null>(null)

const TICK_MS = 650

const DEMO_QUEUE: QcResult[] = SAMPLE_BATCH.map(toQcResult)

function formatVerdictLabel(verdict: string): string {
  return verdict.replace(/_/g, ' ')
}

export function BatchDemoProvider({ children }: { children: ReactNode }) {
  const { appendLog } = useLogs()
  const { recordUsage } = useAiUsage()
  const { settings } = useSettings()
  const { aliasPairs } = useBrandAliases()
  const [completed, setCompleted] = useState<QcResult[]>([])
  const [status, setStatus] = useState<QcProcessStatus>('idle')
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [currentBatchLabel, setCurrentBatchLabel] = useState<string | null>(null)
  const runSeqRef = useRef(0)
  const batchLabelRef = useRef<string | null>(null)
  const prevStatusRef = useRef<QcProcessStatus>(status)
  const sessionReadyRef = useRef(false)
  const total = DEMO_QUEUE.length
  const running = status === 'running'

  const reset = useCallback(() => {
    setCompleted([])
    prevStatusRef.current = 'idle'
    setStatus('idle')
    setStartedAt(null)
    setCurrentBatchLabel(null)
    batchLabelRef.current = null
    appendLog({ category: 'SYSTEM', message: 'QC workspace reset' })
  }, [appendLog])

  const start = useCallback(() => {
    runSeqRef.current += 1
    const label = `QC-${String(runSeqRef.current).padStart(3, '0')}`
    batchLabelRef.current = label
    setCurrentBatchLabel(label)
    setCompleted([])
    setStartedAt(Date.now())
    // Suppress pause→running “resumed” log when Start begins a fresh batch.
    prevStatusRef.current = 'running'
    setStatus('running')

    const shouldAuthenticate =
      !settings.reuseVendorSession || !sessionReadyRef.current
    if (shouldAuthenticate) {
      if (settings.reuseVendorSession) {
        sessionReadyRef.current = true
      }
      appendLog({
        category: 'LOGIN',
        message: 'Session authentication started',
        detail: settings.reuseVendorSession ? 'reuse session enabled' : 'fresh login',
        batchLabel: label,
      })
      appendLog({
        category: 'LOGIN SUCCESSFUL',
        message: 'Session authenticated',
        batchLabel: label,
      })
    }

    appendLog({
      category: 'SYSTEM',
      message: 'QC process started',
      detail: `0/${DEMO_QUEUE.length}`,
      batchLabel: label,
    })
    appendLog({
      category: 'QC',
      message: 'Batch queue ready',
      detail: `${DEMO_QUEUE.length} SKUs`,
      batchLabel: label,
    })
  }, [appendLog, settings.reuseVendorSession])

  const pause = useCallback(() => {
    setStatus((prev) => (prev === 'running' ? 'paused' : prev))
  }, [])

  const resume = useCallback(() => {
    setStatus((prev) => (prev === 'paused' ? 'running' : prev))
  }, [])

  const stop = useCallback(() => {
    setStatus((prev) => {
      if (prev === 'running' || prev === 'paused') return 'stopped'
      return prev
    })
  }, [])

  useEffect(() => {
    const prev = prevStatusRef.current
    prevStatusRef.current = status
    if (prev === status) return
    const label = batchLabelRef.current ?? undefined
    if (prev === 'running' && status === 'paused') {
      appendLog({ category: 'SYSTEM', message: 'QC process paused', batchLabel: label })
    } else if (prev === 'paused' && status === 'running') {
      appendLog({ category: 'SYSTEM', message: 'QC process resumed', batchLabel: label })
    } else if ((prev === 'running' || prev === 'paused') && status === 'stopped') {
      appendLog({ category: 'SYSTEM', message: 'QC process stopped', batchLabel: label })
    } else if (status === 'done' && prev === 'running') {
      appendLog({
        category: 'QC',
        message: 'QC process completed',
        detail: `${total}/${total}`,
        batchLabel: label,
      })
      appendLog({
        category: 'SYSTEM',
        message: 'Batch finished successfully',
        batchLabel: label,
      })
    }
  }, [status, appendLog, total])

  useEffect(() => {
    if (status !== 'running') return
    if (completed.length >= total) {
      setStatus('done')
      return
    }
    const timer = window.setTimeout(() => {
      const result = applyQcThresholdsToResult(DEMO_QUEUE[completed.length], settings, {
        brandAliases: aliasPairs,
      })
      const nextCount = completed.length + 1
      const label = batchLabelRef.current ?? undefined
      const sku =
        result.identity.find((f) => f.key === 'sku')?.value ??
        result.identity[0]?.value ??
        result.id

      const inTok = result.inputTokens ?? 0
      const outTok = result.outputTokens ?? 0
      if (inTok > 0 || outTok > 0) {
        recordUsage(inTok, outTok)
      }
      setCompleted((prev) => [...prev, result])

      appendLog({
        category: 'SCRAPING',
        message: `Fetched listing data for ${sku}`,
        detail: settings.headlessScraping
          ? result.id
          : `${result.id} · visible browser`,
        batchLabel: label,
      })
      appendLog({
        category: 'AI',
        message: `Model comparison finished for ${sku}`,
        detail: `${result.inputTokens ?? 0} in / ${result.outputTokens ?? 0} out`,
        batchLabel: label,
      })

      const verdictLabel = formatVerdictLabel(result.verdict)
      if (result.verdict === 'FAIL') {
        appendLog({
          category: 'ERROR',
          message: `QC FAIL — ${sku}`,
          detail: `${nextCount}/${total} · ${verdictLabel}`,
          batchLabel: label,
        })
      } else if (result.verdict === 'MANUAL_REVIEW') {
        appendLog({
          category: 'WARNING',
          message: `Manual review required — ${sku}`,
          detail: `${nextCount}/${total} · ${verdictLabel}`,
          batchLabel: label,
        })
      } else {
        appendLog({
          category: 'QC',
          message: `PASS — ${sku}`,
          detail: `${nextCount}/${total}`,
          batchLabel: label,
        })
      }
    }, TICK_MS)
    return () => window.clearTimeout(timer)
  }, [status, completed.length, total, appendLog, recordUsage, settings, aliasPairs])

  const value = useMemo(
    () => ({
      total,
      completed,
      status,
      running,
      startedAt,
      currentBatchLabel,
      start,
      pause,
      resume,
      stop,
      reset,
    }),
    [
      total,
      completed,
      status,
      running,
      startedAt,
      currentBatchLabel,
      start,
      pause,
      resume,
      stop,
      reset,
    ],
  )

  return <BatchDemoContext.Provider value={value}>{children}</BatchDemoContext.Provider>
}

export function useBatchDemo() {
  const ctx = useContext(BatchDemoContext)
  if (!ctx) throw new Error('useBatchDemo must be used within BatchDemoProvider')
  return ctx
}
