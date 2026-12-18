import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { getQcBatchSession, pauseQcBatch, resumeQcBatch, stopQcBatch } from '../services/qcApi'
import { ensureVendorLoginBeforeScrape } from '../services/vendorSession/vendorLoginGate'
import { completeBatchInProcess } from '../services/qc/qcEngineService'
import { buildFailedQcResult } from '../services/qc/listingQcMapper'
import { processQcRowForBatch } from '../services/qc/qcRowApi'
import { useAiUsage } from './AiUsageContext'
import { useErrorEngine } from './ErrorEngineContext'
import { useLogs } from './LogsContext'
import { useBrandAliases } from './BrandAliasContext'
import { useSettings } from './SettingsContext'
import { emitQcErrorNotification } from '../services/qc/qcEngineNotifications'
import type { QcProcessStatus, QcResult } from '../types/qc'
import type { InputRow } from '../utils/inputParse'
import {
  clearExportLockSnapshot,
  lockExportSnapshot,
  readExportDraft,
} from '../utils/customExportDraft'
import {
  clearLiveOutputHistory,
  loadLiveOutputHistory,
  saveLiveOutputHistory,
} from '../services/qcLiveOutputApi'

export type StartQcPayload = {
  sessionId: string
}

type BatchDemoContextValue = {
  total: number
  /** Index into `completed` where the current/last batch started (history before this is preserved). */
  batchOrigin: number
  /** Rows finished in the current/last batch (`completed.length - batchOrigin`). */
  batchCompletedCount: number
  completed: QcResult[]
  status: QcProcessStatus
  running: boolean
  startedAt: number | null
  currentBatchLabel: string | null
  hasBatchQueue: boolean
  /** False until persisted Live Output history has been loaded (or failed open). */
  historyReady: boolean
  start: (payload: StartQcPayload) => Promise<void>
  /** Publish a finished Sandbox single-run into Live Output (appends; stops any in-flight batch). */
  recordSandboxResult: (result: QcResult) => Promise<void>
  pause: () => Promise<void>
  resume: () => Promise<void>
  stop: () => Promise<void>
  reset: () => Promise<void>
}

const PERSIST_DEBOUNCE_MS = 400

const BatchDemoContext = createContext<BatchDemoContextValue | null>(null)

const TICK_MS = 650

function formatVerdictLabel(verdict: string): string {
  return verdict.replace(/_/g, ' ')
}

/** Stable unique row id so repeated SKUs never collide in Live Output / React keys. */
function withUniqueLiveOutputId(result: QcResult, seq: number): QcResult {
  const base = (result.id || 'row').trim() || 'row'
  const stamp = `${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 9)}`
  return { ...result, id: `${base}__${stamp}` }
}

export function BatchDemoProvider({ children }: { children: ReactNode }) {
  const { appendLog } = useLogs()
  const { recordUsage } = useAiUsage()
  const { settings } = useSettings()
  const { brandCompanyTable, aliasPairs, autoAcceptExactBrandMatchFromQc } = useBrandAliases()
  const [completed, setCompleted] = useState<QcResult[]>([])
  const [total, setTotal] = useState(0)
  const [batchOrigin, setBatchOrigin] = useState(0)
  const [status, setStatus] = useState<QcProcessStatus>('idle')
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [currentBatchLabel, setCurrentBatchLabel] = useState<string | null>(null)
  const [historyReady, setHistoryReady] = useState(false)
  const runSeqRef = useRef(0)
  const batchLabelRef = useRef<string | null>(null)
  const prevStatusRef = useRef<QcProcessStatus>(status)
  const sessionReadyRef = useRef(false)
  const queueRef = useRef<InputRow[]>([])
  const sessionIdRef = useRef<string | null>(null)
  const statusRef = useRef<QcProcessStatus>(status)
  statusRef.current = status
  const processingRowRef = useRef(false)
  const batchOriginRef = useRef(0)
  batchOriginRef.current = batchOrigin
  const completedRef = useRef(completed)
  completedRef.current = completed
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const persistGenRef = useRef(0)
  const { handleScrapeFailure, isRecovering, resetRecoveryUi } = useErrorEngine()
  const running = status === 'running'
  const batchCompletedCount = Math.max(0, completed.length - batchOrigin)

  useEffect(() => {
    let cancelled = false
    void loadLiveOutputHistory().then((result) => {
      if (cancelled) return
      const snapshot = result.snapshot
      if (snapshot && snapshot.completed.length > 0) {
        const memory = completedRef.current
        // Never clobber rows already appended while the async load was in flight.
        let merged = snapshot.completed
        if (memory.length > 0) {
          const seen = new Set(memory.map((row) => row.id))
          const fromDisk = snapshot.completed.filter((row) => !seen.has(row.id))
          merged = fromDisk.length === 0 ? memory : [...fromDisk, ...memory]
        }
        setCompleted(merged)
        if (statusRef.current !== 'running' && statusRef.current !== 'paused') {
          setBatchOrigin(merged.length)
          batchOriginRef.current = merged.length
          setTotal(0)
        }
        runSeqRef.current = Math.max(runSeqRef.current, snapshot.runSeq)
        if (!batchLabelRef.current) {
          batchLabelRef.current = snapshot.currentBatchLabel
          setCurrentBatchLabel(snapshot.currentBatchLabel)
        }
        setStartedAt((prev) => prev ?? snapshot.startedAt)
        if (statusRef.current === 'idle') {
          prevStatusRef.current = 'done'
          setStatus('done')
        }
      }
      setHistoryReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!historyReady) return
    // Empty snapshots are written only by reset() — never auto-persist [] over a real history.
    if (completed.length === 0) return
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current)
    const gen = persistGenRef.current
    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null
      if (gen !== persistGenRef.current) return
      void saveLiveOutputHistory({
        completed,
        runSeq: runSeqRef.current,
        currentBatchLabel: batchLabelRef.current,
        startedAt,
      })
    }, PERSIST_DEBOUNCE_MS)
    return () => {
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current)
    }
  }, [historyReady, completed, startedAt, currentBatchLabel])

  const reset = useCallback(async () => {
    const sessionId = sessionIdRef.current
    if (
      sessionId &&
      (statusRef.current === 'running' || statusRef.current === 'paused')
    ) {
      await stopQcBatch({ sessionId })
    }
    persistGenRef.current += 1
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current)
      persistTimerRef.current = null
    }
    setCompleted([])
    queueRef.current = []
    sessionIdRef.current = null
    setTotal(0)
    setBatchOrigin(0)
    prevStatusRef.current = 'idle'
    setStatus('idle')
    setStartedAt(null)
    setCurrentBatchLabel(null)
    batchLabelRef.current = null
    sessionReadyRef.current = false
    resetRecoveryUi()
    clearExportLockSnapshot()
    await clearLiveOutputHistory()
    appendLog({ category: 'SYSTEM', message: 'QC workspace reset' })
  }, [appendLog, resetRecoveryUi])

  const start = useCallback(
    async (payload: StartQcPayload) => {
      const session = await getQcBatchSession(payload.sessionId)
      if (!session.ok) {
        appendLog({
          category: 'ERROR',
          message: 'Cannot start QC',
          detail: session.error,
        })
        return
      }
      if (session.rows.length === 0) {
        appendLog({
          category: 'ERROR',
          message: 'Cannot start QC',
          detail: 'Validated batch has no rows',
        })
        return
      }
      if (session.state !== 'running') {
        appendLog({
          category: 'ERROR',
          message: 'Cannot start QC',
          detail:
            session.state === 'validated'
              ? 'Press Start QC on Upload after validation.'
              : `Batch session is ${session.state}. Validate and start a new batch.`,
        })
        return
      }

      queueRef.current = session.rows
      sessionIdRef.current = payload.sessionId
      const origin = completedRef.current.length
      setBatchOrigin(origin)
      batchOriginRef.current = origin
      setTotal(session.rows.length)

      runSeqRef.current += 1
      const label = `QC-${String(runSeqRef.current).padStart(3, '0')}`
      batchLabelRef.current = label
      setCurrentBatchLabel(label)
      // Keep prior Live Output rows; new batch results append after `origin`.
      setStartedAt(Date.now())
      prevStatusRef.current = 'running'
      setStatus('running')
      lockExportSnapshot(readExportDraft())

      await ensureVendorLoginBeforeScrape(
        settings,
        { sessionReady: sessionReadyRef },
        appendLog,
        label,
      )

      appendLog({
        category: 'SYSTEM',
        message: 'QC process started',
        detail: `0/${session.rows.length}`,
        batchLabel: label,
      })
      appendLog({
        category: 'QC',
        message: 'Batch queue ready',
        detail: `${session.rows.length} SKUs from validated upload`,
        batchLabel: label,
      })
    },
    [appendLog, settings],
  )

  const pause = useCallback(async () => {
    if (statusRef.current !== 'running') return
    const sessionId = sessionIdRef.current
    if (sessionId) {
      const result = await pauseQcBatch({ sessionId })
      if (!result.ok) {
        appendLog({
          category: 'ERROR',
          message: 'Could not pause QC',
          detail: result.error,
          batchLabel: batchLabelRef.current ?? undefined,
        })
        return
      }
    }
    setStatus('paused')
  }, [appendLog])

  const resume = useCallback(async () => {
    if (statusRef.current !== 'paused') return
    const sessionId = sessionIdRef.current
    if (sessionId) {
      const result = await resumeQcBatch({ sessionId })
      if (!result.ok) {
        appendLog({
          category: 'ERROR',
          message: 'Could not resume QC',
          detail: result.error,
          batchLabel: batchLabelRef.current ?? undefined,
        })
        return
      }
    }
    setStatus('running')
  }, [appendLog])

  const stop = useCallback(async () => {
    if (statusRef.current !== 'running' && statusRef.current !== 'paused') return
    const sessionId = sessionIdRef.current
    if (sessionId) {
      const result = await stopQcBatch({ sessionId })
      if (!result.ok) {
        appendLog({
          category: 'ERROR',
          message: 'Could not stop QC',
          detail: result.error,
          batchLabel: batchLabelRef.current ?? undefined,
        })
        return
      }
    }
    setStatus('stopped')
  }, [appendLog])

  const recordSandboxResult = useCallback(async (result: QcResult) => {
    const sessionId = sessionIdRef.current
    if (
      sessionId &&
      (statusRef.current === 'running' || statusRef.current === 'paused')
    ) {
      await stopQcBatch({ sessionId })
    }

    queueRef.current = []
    sessionIdRef.current = null
    sessionReadyRef.current = false
    processingRowRef.current = false
    resetRecoveryUi()

    runSeqRef.current += 1
    const label = `SBX-${String(runSeqRef.current).padStart(3, '0')}`
    batchLabelRef.current = label
    setCurrentBatchLabel(label)
    const origin = completedRef.current.length
    setBatchOrigin(origin)
    batchOriginRef.current = origin
    const unique = withUniqueLiveOutputId(result, runSeqRef.current)
    setCompleted((prev) => [...prev, unique])
    setTotal(1)
    setStartedAt(Date.now())
    // Avoid Upload-style running→done side effects; Sandbox already logged locally.
    prevStatusRef.current = 'done'
    setStatus('done')
    clearExportLockSnapshot()
  }, [resetRecoveryUi])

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
      clearExportLockSnapshot()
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
      if (sessionIdRef.current) {
        completeBatchInProcess(sessionIdRef.current)
      }
      clearExportLockSnapshot()
    } else if (status === 'done' && prev === 'paused') {
      clearExportLockSnapshot()
    }
  }, [status, appendLog, total])

  useEffect(() => {
    if (status !== 'running') return
    if (total <= 0) return
    if (isRecovering || processingRowRef.current) return
    const origin = batchOrigin
    const batchDone = Math.max(0, completed.length - origin)
    if (batchDone >= total) {
      setStatus('done')
      return
    }

    let cancelled = false
    processingRowRef.current = true

    const processRow = async () => {
      await new Promise((resolve) => window.setTimeout(resolve, TICK_MS))
      if (cancelled || statusRef.current !== 'running') return

      const rowIndex = Math.max(0, completed.length - origin)
      const row = queueRef.current[rowIndex]
      if (!row) return

      const label = batchLabelRef.current ?? undefined

      try {
        const result = await processQcRowForBatch(row, {
          rowIndex,
          headless: settings.headlessScraping,
          batchLabel: label,
          settings,
          brandAliases: brandCompanyTable.length ? brandCompanyTable : aliasPairs,
          brandCompanyTable,
          loginGateRefs: { sessionReady: sessionReadyRef },
          appendLog,
        })
        const nextCount = rowIndex + 1
        const sku =
          result.identity.find((f) => f.key === 'sku')?.value ??
          result.identity[0]?.value ??
          result.id

        const inTok = result.inputTokens ?? 0
        const outTok = result.outputTokens ?? 0
        if (inTok > 0 || outTok > 0) {
          recordUsage(inTok, outTok)
        }
        const unique = withUniqueLiveOutputId(result, runSeqRef.current * 1000 + nextCount)
        const brandField = unique.comparisons.find((c) => c.key === 'brand')
        if (brandField) {
          autoAcceptExactBrandMatchFromQc(brandField.sourceValue, brandField.targetValue)
        }
        setCompleted((prev) => [...prev, unique])

        appendLog({
          category: 'SCRAPING',
          message: `Vendor listing scraped for ${sku}`,
          detail: settings.headlessScraping
            ? unique.id
            : `${unique.id} · visible browser`,
          batchLabel: label,
        })
        appendLog({
          category: 'SCRAPING',
          message: `Amazon SP-API listing loaded`,
          detail: unique.identity.find((f) => f.key === 'listing_id')?.value ?? unique.id,
          batchLabel: label,
        })
        appendLog({
          category: 'AI',
          message: `Model comparison finished for ${sku}`,
          detail: `${unique.inputTokens ?? 0} in / ${unique.outputTokens ?? 0} out`,
          batchLabel: label,
        })

        const verdictLabel = formatVerdictLabel(unique.verdict)
        if (unique.verdict === 'FAIL') {
          const nextCompleted = [...completed, unique]
          emitQcErrorNotification({
            batchLabel: label ?? null,
            completed: nextCompleted.slice(origin),
            total,
            status: statusRef.current,
            startedAt: startedAt,
            error_message: `QC FAIL — ${sku} (${verdictLabel})`,
          })
          appendLog({
            category: 'ERROR',
            message: `QC FAIL — ${sku}`,
            detail: `${nextCount}/${total} · ${verdictLabel}`,
            batchLabel: label,
          })
        } else if (unique.verdict === 'MANUAL_REVIEW') {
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
      } catch (error) {
        sessionReadyRef.current = false
        if (!settings.errorEngineEnabled) {
          const detail = error instanceof Error ? error.message : 'Scrape failed'
          emitQcErrorNotification({
            batchLabel: label ?? null,
            completed: completed.slice(origin),
            total,
            status: statusRef.current,
            startedAt,
            error_message: detail,
          })
          appendLog({
            category: 'ERROR',
            message: 'Scrape failed (Error Engine disabled)',
            detail,
            batchLabel: label,
          })
          await pause()
          return
        }
        const recovered = await handleScrapeFailure(error, {
          pause,
          resume,
          batchLabel: label,
        })
        if (recovered) {
          sessionReadyRef.current = true
          return
        }
        const detail = error instanceof Error ? error.message : 'Scrape failed'
        const sku = String(row.part_sku ?? row.sku ?? 'SKU-UNKNOWN')
        const failed = withUniqueLiveOutputId(
          buildFailedQcResult(row, detail),
          runSeqRef.current * 1000 + rowIndex + 1,
        )
        setCompleted((prev) => [...prev, failed])
        appendLog({
          category: 'ERROR',
          message: `QC row skipped — ${sku}`,
          detail,
          batchLabel: label,
        })
      } finally {
        processingRowRef.current = false
      }
    }

    void processRow()

    return () => {
      cancelled = true
      processingRowRef.current = false
    }
  }, [
    status,
    completed.length,
    total,
    batchOrigin,
    completed,
    startedAt,
    isRecovering,
    appendLog,
    recordUsage,
    settings,
    aliasPairs,
    brandCompanyTable,
    autoAcceptExactBrandMatchFromQc,
    handleScrapeFailure,
    pause,
    resume,
  ])

  const value = useMemo(
    () => ({
      total,
      batchOrigin,
      batchCompletedCount,
      completed,
      status,
      running,
      startedAt,
      currentBatchLabel,
      hasBatchQueue: total > 0,
      historyReady,
      start,
      recordSandboxResult,
      pause,
      resume,
      stop,
      reset,
    }),
    [
      total,
      batchOrigin,
      batchCompletedCount,
      completed,
      status,
      running,
      startedAt,
      currentBatchLabel,
      historyReady,
      start,
      recordSandboxResult,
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
