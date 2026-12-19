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
import {
  completeQcBatch,
  getQcBatchSession,
  getQcBatchSessionMeta,
  pauseQcBatch,
  resumeQcBatch,
  stopQcBatch,
} from '../services/qcApi'
import { ensureVendorLoginBeforeScrape } from '../services/vendorSession/vendorLoginGate'
import { buildFailedQcResult } from '../services/qc/listingQcMapper'
import { processAndPersistBatchRow } from '../services/qc/qcRowApi'
import { useAiUsageActions } from './AiUsageContext'
import { useErrorEngine } from './ErrorEngineContext'
import { useLogActions } from './LogsContext'
import { useBrandAliases } from './BrandAliasContext'
import { useSettings } from './SettingsContext'
import { emitQcErrorNotification } from '../services/qc/qcEngineNotifications'
import type {
  LiveOutputDiscoveredSchema,
  LiveOutputRowSummary,
  LiveOutputStats,
  QcProcessStatus,
  QcResult,
} from '../types/qc'
import type { InputRow } from '../utils/inputParse'
import { isElectronDesktop } from '../utils/electronBridge'
import {
  clearExportLockSnapshot,
  lockExportSnapshot,
  readExportDraft,
} from '../utils/customExportDraft'
import {
  appendLiveOutputRow,
  clearLiveOutputHistory,
  createEmptyLiveOutputStats,
  getLiveOutputStats,
  startLiveOutputBatchMeta,
} from '../services/qcLiveOutputApi'
import { logQcRowVerdict } from '../services/qc/qcPipelineLogging'

export type StartQcPayload = {
  sessionId: string
}

type LiveRowListener = (rows: LiveOutputRowSummary[]) => void

type BatchActionsValue = {
  start: (payload: StartQcPayload) => Promise<void>
  /** Publish a finished Sandbox single-run into Live Output (appends; stops any in-flight batch). */
  recordSandboxResult: (result: QcResult) => Promise<void>
  pause: () => Promise<void>
  resume: () => Promise<void>
  stop: () => Promise<void>
  reset: () => Promise<void>
}

type BatchDemoContextValue = BatchActionsValue & {
  total: number
  /** Index where the current/last batch started (history before this is preserved). */
  batchOrigin: number
  /** Rows finished in the current/last batch (`totalCompletedCount - batchOrigin`). */
  batchCompletedCount: number
  totalCompletedCount: number
  counts: LiveOutputStats['counts']
  batchCounts: LiveOutputStats['batchCounts']
  aiTotals: LiveOutputStats['aiTotals']
  discoveredSchema: LiveOutputDiscoveredSchema
  status: QcProcessStatus
  running: boolean
  startedAt: number | null
  currentBatchLabel: string | null
  hasBatchQueue: boolean
  /** False until persisted Live Output stats have been loaded (or failed open). */
  historyReady: boolean
  /** Monotonic counter bumped when rows are appended or cleared. */
  dataVersion: number
  /** Subscribe to newly arrived row summaries (coalesced ~150ms) for zero-IPC Page 1 live prepends. */
  subscribeLiveRows: (listener: LiveRowListener) => () => void
}

const UI_FLUSH_MS = 150
const TICK_MS = 650

const BatchActionsContext = createContext<BatchActionsValue | null>(null)
const BatchDemoContext = createContext<BatchDemoContextValue | null>(null)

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
  const { appendLog } = useLogActions()
  const { recordUsage } = useAiUsageActions()
  const { settings } = useSettings()
  const { brandCompanyTable, aliasPairs, autoAcceptExactBrandMatchFromQc } = useBrandAliases()
  const { handleScrapeFailure, isRecovering, resetRecoveryUi } = useErrorEngine()

  const [stats, setStats] = useState<LiveOutputStats>(createEmptyLiveOutputStats)
  const [total, setTotal] = useState(0)
  const [status, setStatus] = useState<QcProcessStatus>('idle')
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [currentBatchLabel, setCurrentBatchLabel] = useState<string | null>(null)
  const [historyReady, setHistoryReady] = useState(false)
  const [dataVersion, setDataVersion] = useState(0)

  const statsRef = useRef(stats)
  const runSeqRef = useRef(0)
  const batchLabelRef = useRef<string | null>(null)
  const prevStatusRef = useRef<QcProcessStatus>('idle')
  const sessionReadyRef = useRef(false)
  // Browser-only fallback queue (Electron keeps all 15k rows in Main qcBatchStore).
  const browserQueueRef = useRef<InputRow[]>([])
  const sessionIdRef = useRef<string | null>(null)
  const statusRef = useRef<QcProcessStatus>('idle')
  const processingRowRef = useRef(false)
  const nextRowIndexRef = useRef(0)
  const rowRecoveryRef = useRef<{ rowIndex: number; attempts: number }>({
    rowIndex: -1,
    attempts: 0,
  })

  const liveRowListenersRef = useRef<Set<LiveRowListener>>(new Set())
  const pendingSummariesRef = useRef<LiveOutputRowSummary[]>([])
  const pendingStatsRef = useRef<LiveOutputStats | null>(null)
  const uiFlushTimerRef = useRef<number | null>(null)

  useEffect(() => {
    statsRef.current = stats
  }, [stats])

  useEffect(() => {
    statusRef.current = status
  }, [status])

  const flushPendingUi = useCallback(() => {
    if (uiFlushTimerRef.current !== null) {
      window.clearTimeout(uiFlushTimerRef.current)
      uiFlushTimerRef.current = null
    }
    const nextStats = pendingStatsRef.current
    pendingStatsRef.current = null
    if (nextStats) {
      statsRef.current = nextStats
      setStats(nextStats)
      setDataVersion((v) => v + 1)
    }
    const batch = pendingSummariesRef.current
    if (batch.length > 0) {
      pendingSummariesRef.current = []
      for (const listener of liveRowListenersRef.current) {
        try {
          listener(batch)
        } catch {
          // isolate subscriber failures
        }
      }
    }
  }, [])

  const scheduleUiFlush = useCallback(
    (summary: LiveOutputRowSummary, nextStats: LiveOutputStats) => {
      pendingStatsRef.current = nextStats
      pendingSummariesRef.current.push(summary)
      if (uiFlushTimerRef.current === null) {
        uiFlushTimerRef.current = window.setTimeout(flushPendingUi, UI_FLUSH_MS)
      }
    },
    [flushPendingUi],
  )

  useEffect(() => {
    return () => {
      if (uiFlushTimerRef.current !== null) {
        window.clearTimeout(uiFlushTimerRef.current)
      }
    }
  }, [])

  const subscribeLiveRows = useCallback((listener: LiveRowListener) => {
    liveRowListenersRef.current.add(listener)
    return () => {
      liveRowListenersRef.current.delete(listener)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void getLiveOutputStats().then((loaded) => {
      if (cancelled) return
      if (loaded.totalCount > 0) {
        statsRef.current = loaded
        setStats(loaded)
        runSeqRef.current = Math.max(runSeqRef.current, loaded.runSeq)
        if (!batchLabelRef.current && loaded.currentBatchLabel) {
          batchLabelRef.current = loaded.currentBatchLabel
          setCurrentBatchLabel(loaded.currentBatchLabel)
        }
        setStartedAt((prev) => prev ?? loaded.startedAt)
        if (statusRef.current === 'idle') {
          prevStatusRef.current = 'done'
          statusRef.current = 'done'
          setStatus('done')
        }
        setDataVersion((v) => v + 1)
      }
      setHistoryReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const reset = useCallback(async () => {
    const sessionId = sessionIdRef.current
    if (
      sessionId &&
      (statusRef.current === 'running' || statusRef.current === 'paused')
    ) {
      await stopQcBatch({ sessionId })
    }
    if (uiFlushTimerRef.current !== null) {
      window.clearTimeout(uiFlushTimerRef.current)
      uiFlushTimerRef.current = null
    }
    pendingStatsRef.current = null
    pendingSummariesRef.current = []

    browserQueueRef.current = []
    sessionIdRef.current = null
    nextRowIndexRef.current = 0
    processingRowRef.current = false
    const empty = createEmptyLiveOutputStats()
    statsRef.current = empty
    setStats(empty)
    setTotal(0)
    prevStatusRef.current = 'idle'
    statusRef.current = 'idle'
    setStatus('idle')
    setStartedAt(null)
    setCurrentBatchLabel(null)
    batchLabelRef.current = null
    sessionReadyRef.current = false
    resetRecoveryUi()
    clearExportLockSnapshot()
    await clearLiveOutputHistory()
    setDataVersion((v) => v + 1)
    appendLog({ category: 'SYSTEM', message: 'QC workspace reset' })
  }, [appendLog, resetRecoveryUi])

  const start = useCallback(
    async (payload: StartQcPayload) => {
      let rowCount = 0
      if (isElectronDesktop()) {
        const meta = await getQcBatchSessionMeta(payload.sessionId)
        if (!meta.ok) {
          appendLog({ category: 'ERROR', message: 'Cannot start QC', detail: meta.error })
          return
        }
        if (meta.total === 0) {
          appendLog({
            category: 'ERROR',
            message: 'Cannot start QC',
            detail: 'Validated batch has no rows',
          })
          return
        }
        if (meta.state !== 'running') {
          appendLog({
            category: 'ERROR',
            message: 'Cannot start QC',
            detail:
              meta.state === 'validated'
                ? 'Press Start QC on Upload after validation.'
                : `Batch session is ${meta.state}. Validate and start a new batch.`,
          })
          return
        }
        rowCount = meta.total
        browserQueueRef.current = []
      } else {
        const session = await getQcBatchSession(payload.sessionId)
        if (!session.ok) {
          appendLog({ category: 'ERROR', message: 'Cannot start QC', detail: session.error })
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
        browserQueueRef.current = session.rows
        rowCount = session.rows.length
      }

      sessionIdRef.current = payload.sessionId
      nextRowIndexRef.current = 0
      setTotal(rowCount)

      runSeqRef.current += 1
      const label = `QC-${String(runSeqRef.current).padStart(3, '0')}`
      const now = Date.now()
      batchLabelRef.current = label
      setCurrentBatchLabel(label)
      setStartedAt(now)

      const updatedStats = await startLiveOutputBatchMeta({
        runSeq: runSeqRef.current,
        currentBatchLabel: label,
        startedAt: now,
      })
      statsRef.current = updatedStats
      setStats(updatedStats)

      prevStatusRef.current = 'running'
      statusRef.current = 'running'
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
        detail: `0/${rowCount}`,
        batchLabel: label,
      })
      appendLog({
        category: 'QC',
        message: 'Batch queue ready',
        detail: `${rowCount} SKUs from validated upload`,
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
    flushPendingUi()
    statusRef.current = 'paused'
    setStatus('paused')
  }, [appendLog, flushPendingUi])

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
    statusRef.current = 'running'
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
    flushPendingUi()
    statusRef.current = 'stopped'
    setStatus('stopped')
  }, [appendLog, flushPendingUi])

  const recordSandboxResult = useCallback(
    async (result: QcResult) => {
      const sessionId = sessionIdRef.current
      if (
        sessionId &&
        (statusRef.current === 'running' || statusRef.current === 'paused')
      ) {
        await stopQcBatch({ sessionId })
      }

      browserQueueRef.current = []
      sessionIdRef.current = null
      sessionReadyRef.current = false
      processingRowRef.current = false
      nextRowIndexRef.current = 0
      resetRecoveryUi()

      runSeqRef.current += 1
      const label = `SBX-${String(runSeqRef.current).padStart(3, '0')}`
      const now = Date.now()
      batchLabelRef.current = label
      setCurrentBatchLabel(label)
      setTotal(1)
      setStartedAt(now)

      await startLiveOutputBatchMeta({
        runSeq: runSeqRef.current,
        currentBatchLabel: label,
        startedAt: now,
      })

      const unique = withUniqueLiveOutputId(result, runSeqRef.current)
      const { summary, stats: nextStats } = await appendLiveOutputRow(unique, {
        runSeq: runSeqRef.current,
        currentBatchLabel: label,
        startedAt: now,
        batchLabel: label,
        source: 'Sandbox',
      })

      flushPendingUi()
      statsRef.current = nextStats
      setStats(nextStats)
      setDataVersion((v) => v + 1)
      for (const listener of liveRowListenersRef.current) {
        try {
          listener([summary])
        } catch {
          // ignore
        }
      }

      prevStatusRef.current = 'done'
      statusRef.current = 'done'
      setStatus('done')
      clearExportLockSnapshot()
    },
    [flushPendingUi, resetRecoveryUi],
  )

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
        void completeQcBatch(sessionIdRef.current)
      }
      clearExportLockSnapshot()
    } else if (status === 'done' && prev === 'paused') {
      clearExportLockSnapshot()
    }
  }, [status, appendLog, total])

  // Drive the sequential batch worker loop without depending on `completed` array or `dataVersion`.
  const [loopTrigger, setLoopTrigger] = useState(0)

  useEffect(() => {
    if (status !== 'running') return
    if (total <= 0) return
    if (isRecovering || processingRowRef.current) return

    const rowIndex = nextRowIndexRef.current
    if (rowIndex >= total) {
      flushPendingUi()
      statusRef.current = 'done'
      setStatus('done')
      return
    }

    const sessionId = sessionIdRef.current
    if (!sessionId) return

    let cancelled = false
    processingRowRef.current = true

    const processRow = async () => {
      await new Promise((resolve) => window.setTimeout(resolve, TICK_MS))
      if (cancelled || statusRef.current !== 'running') return

      const row = browserQueueRef.current[rowIndex]
      const label = batchLabelRef.current ?? undefined
      const nextCount = rowIndex + 1

      try {
        const outcome = await processAndPersistBatchRow(
          {
            sessionId,
            row,
            rowIndex,
            persistMeta: {
              seq: runSeqRef.current * 1000 + nextCount,
              runSeq: runSeqRef.current,
              currentBatchLabel: label ?? null,
              startedAt,
              source: 'Upload',
            },
          },
          {
            rowIndex,
            headless: settings.headlessScraping,
            batchLabel: label,
            settings,
            brandAliases: brandCompanyTable.length ? brandCompanyTable : aliasPairs,
            brandCompanyTable,
            loginGateRefs: { sessionReady: sessionReadyRef },
            appendLog,
          },
        )

        if (cancelled) return

        nextRowIndexRef.current = nextCount

        if (outcome.inputTokens > 0 || outcome.outputTokens > 0) {
          recordUsage(outcome.inputTokens, outcome.outputTokens, outcome.usageCalls)
        }
        if (outcome.brandPair) {
          autoAcceptExactBrandMatchFromQc(
            outcome.brandPair.sourceValue,
            outcome.brandPair.targetValue,
          )
        }

        scheduleUiFlush(outcome.summary, outcome.stats)

        if (outcome.summary.verdict === 'FAIL') {
          emitQcErrorNotification({
            batchLabel: label ?? null,
            completedCount: nextCount,
            passCount: outcome.stats.batchCounts.pass,
            total,
            status: statusRef.current,
            startedAt,
            error_message: `QC FAIL — ${outcome.summary.sku} (${formatVerdictLabel(outcome.summary.verdict)})`,
          })
        }

        appendLog({
          category: 'QC',
          message: `QC ${formatVerdictLabel(outcome.summary.verdict)} — ${outcome.summary.sku}`,
          detail: outcome.summary.reason !== '—' ? outcome.summary.reason : `${nextCount}/${total}`,
          batchLabel: label,
        })
      } catch (error) {
        if (cancelled) return
        sessionReadyRef.current = false
        if (!settings.errorEngineEnabled) {
          const detail = error instanceof Error ? error.message : 'Scrape failed'
          emitQcErrorNotification({
            batchLabel: label ?? null,
            completedCount: rowIndex,
            passCount: statsRef.current.batchCounts.pass,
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
        const prevRecovery = rowRecoveryRef.current
        const attemptsForRow = prevRecovery.rowIndex === rowIndex ? prevRecovery.attempts : 0
        const MAX_ROW_RECOVERY_RETRIES = 2
        if (attemptsForRow < MAX_ROW_RECOVERY_RETRIES) {
          const recovered = await handleScrapeFailure(error, {
            pause,
            resume,
            batchLabel: label,
          })
          if (recovered) {
            rowRecoveryRef.current = { rowIndex, attempts: attemptsForRow + 1 }
            sessionReadyRef.current = true
            return
          }
        }
        rowRecoveryRef.current = { rowIndex: -1, attempts: 0 }
        const detail = error instanceof Error ? error.message : 'Scrape failed'
        const sku = String(row?.part_sku ?? row?.sku ?? `ROW-${rowIndex + 1}`)
        const failed = withUniqueLiveOutputId(
          buildFailedQcResult(row ?? { sku }, detail),
          runSeqRef.current * 1000 + nextCount,
        )
        const { summary, stats: nextStats } = await appendLiveOutputRow(failed, {
          runSeq: runSeqRef.current,
          currentBatchLabel: label ?? null,
          startedAt,
          batchLabel: label ?? null,
          source: 'Upload',
        })
        nextRowIndexRef.current = nextCount
        scheduleUiFlush(summary, nextStats)
        logQcRowVerdict(appendLog, failed, {
          batchLabel: label,
          rowProgress: `${nextCount}/${total}`,
        })
        appendLog({
          category: 'ERROR',
          message: `QC row skipped — ${sku}`,
          detail,
          batchLabel: label,
        })
      } finally {
        processingRowRef.current = false
        if (!cancelled && statusRef.current === 'running') {
          setLoopTrigger((n) => n + 1)
        }
      }
    }

    void processRow()

    return () => {
      cancelled = true
      processingRowRef.current = false
    }
  }, [
    status,
    total,
    startedAt,
    isRecovering,
    loopTrigger,
    appendLog,
    recordUsage,
    settings,
    aliasPairs,
    brandCompanyTable,
    autoAcceptExactBrandMatchFromQc,
    handleScrapeFailure,
    pause,
    resume,
    flushPendingUi,
    scheduleUiFlush,
  ])

  const running = status === 'running'
  const batchCompletedCount = Math.max(0, stats.totalCount - stats.batchOrigin)

  const actionsValue = useMemo<BatchActionsValue>(
    () => ({
      start,
      recordSandboxResult,
      pause,
      resume,
      stop,
      reset,
    }),
    [start, recordSandboxResult, pause, resume, stop, reset],
  )

  const value = useMemo<BatchDemoContextValue>(
    () => ({
      total,
      batchOrigin: stats.batchOrigin,
      batchCompletedCount,
      totalCompletedCount: stats.totalCount,
      counts: stats.counts,
      batchCounts: stats.batchCounts,
      aiTotals: stats.aiTotals,
      discoveredSchema: stats.discoveredSchema,
      status,
      running,
      startedAt,
      currentBatchLabel,
      hasBatchQueue: total > 0,
      historyReady,
      dataVersion,
      subscribeLiveRows,
      start,
      recordSandboxResult,
      pause,
      resume,
      stop,
      reset,
    }),
    [
      total,
      stats,
      batchCompletedCount,
      status,
      running,
      startedAt,
      currentBatchLabel,
      historyReady,
      dataVersion,
      subscribeLiveRows,
      start,
      recordSandboxResult,
      pause,
      resume,
      stop,
      reset,
    ],
  )

  return (
    <BatchActionsContext.Provider value={actionsValue}>
      <BatchDemoContext.Provider value={value}>{children}</BatchDemoContext.Provider>
    </BatchActionsContext.Provider>
  )
}

export function useBatchDemo() {
  const ctx = useContext(BatchDemoContext)
  if (!ctx) throw new Error('useBatchDemo must be used within BatchDemoProvider')
  return ctx
}

export function useBatchActions() {
  const ctx = useContext(BatchActionsContext)
  if (!ctx) throw new Error('useBatchActions must be used within BatchDemoProvider')
  return ctx
}
