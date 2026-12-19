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
import { LOG_CATEGORIES, type AppendLogInput, type QcLogEntry } from '../types/log'
import { isElectronDesktop } from '../utils/electronBridge'

const MAX_BROWSER_LOGS = 5000
const LOG_FLUSH_MS = 200

type LogsActionsValue = {
  appendLog: (input: AppendLogInput) => void
  /** Instant clear — drops logs from SQLite / memory. */
  clearLogs: () => void
}

type LogsContextValue = LogsActionsValue & {
  /** In browser-only mode holds up to MAX_BROWSER_LOGS; in Electron mode empty (LogsPage queries SQLite). */
  logs: QcLogEntry[]
  /** Known filter categories for the Logs UI. */
  categories: readonly string[]
  /** Monotonic revision bumped when new logs flush (used by LogsPage to refresh its current page). */
  logsVersion: number
}

const LogsActionsContext = createContext<LogsActionsValue | null>(null)
const LogsContext = createContext<LogsContextValue | null>(null)

let logSeq = 0

function nextLogId(at: number): string {
  logSeq += 1
  return `log-${at}-${logSeq}`
}

function hasElectronLogsBridge(): boolean {
  return isElectronDesktop() && Boolean(window.electronAPI?.qcLogs)
}

/**
 * Global, vendor-neutral log store.
 * Writers subscribe to `useLogActions()` so they never re-render when logs arrive.
 * In Electron desktop mode, logs are batched into SQLite `qc_logs` (0 logs in renderer RAM).
 */
export function LogsProvider({ children }: { children: ReactNode }) {
  const [logs, setLogs] = useState<QcLogEntry[]>([])
  const [logsVersion, setLogsVersion] = useState(0)
  const seenCategoriesRef = useRef<Set<string>>(new Set(LOG_CATEGORIES))
  const pendingRef = useRef<QcLogEntry[]>([])
  const flushTimerRef = useRef<number | null>(null)

  const flushPending = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current)
      flushTimerRef.current = null
    }
    const batch = pendingRef.current
    if (batch.length === 0) return
    pendingRef.current = []

    if (hasElectronLogsBridge()) {
      void window.electronAPI!.qcLogs!.appendBatch(batch).then(() => {
        setLogsVersion((v) => v + 1)
      })
      return
    }

    setLogs((prev) => {
      const combined = prev.length === 0 ? batch : prev.concat(batch)
      if (combined.length > MAX_BROWSER_LOGS) {
        return combined.slice(combined.length - MAX_BROWSER_LOGS)
      }
      return combined
    })
    setLogsVersion((v) => v + 1)
  }, [])

  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.electronAPI?.qcLogs : undefined
    if (!api?.onFlushed) return undefined
    return api.onFlushed(() => {
      setLogsVersion((v) => v + 1)
    })
  }, [])

  useEffect(() => {
    return () => {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current)
      }
    }
  }, [])

  const appendLog = useCallback(
    (input: AppendLogInput) => {
      const message = input.message.trim()
      if (!message) return
      const at = input.at ?? Date.now()
      const category = (input.category || 'INFO').toString().trim().toUpperCase() || 'INFO'
      seenCategoriesRef.current.add(category)
      const entry: QcLogEntry = {
        id: nextLogId(at),
        at,
        category,
        message,
        detail: input.detail?.trim() || undefined,
        batchLabel: input.batchLabel?.trim() || undefined,
      }
      pendingRef.current.push(entry)
      if (pendingRef.current.length >= 50) {
        flushPending()
      } else if (flushTimerRef.current === null) {
        flushTimerRef.current = window.setTimeout(flushPending, LOG_FLUSH_MS)
      }
    },
    [flushPending],
  )

  const clearLogs = useCallback(() => {
    pendingRef.current = []
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current)
      flushTimerRef.current = null
    }
    if (hasElectronLogsBridge()) {
      void window.electronAPI!.qcLogs!.clear().then(() => {
        setLogsVersion((v) => v + 1)
      })
    }
    setLogs([])
    setLogsVersion((v) => v + 1)
  }, [])

  const categories = useMemo(() => {
    const known = [...LOG_CATEGORIES]
    const extras = [...seenCategoriesRef.current]
      .filter((c) => !known.includes(c as (typeof LOG_CATEGORIES)[number]))
      .sort()
    return [...known, ...extras]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logsVersion])

  const actionsValue = useMemo(
    () => ({ appendLog, clearLogs }),
    [appendLog, clearLogs],
  )

  const value = useMemo(
    () => ({ logs, categories, logsVersion, appendLog, clearLogs }),
    [logs, categories, logsVersion, appendLog, clearLogs],
  )

  return (
    <LogsActionsContext.Provider value={actionsValue}>
      <LogsContext.Provider value={value}>{children}</LogsContext.Provider>
    </LogsActionsContext.Provider>
  )
}

export function useLogs(): LogsContextValue {
  const ctx = useContext(LogsContext)
  if (!ctx) throw new Error('useLogs must be used within LogsProvider')
  return ctx
}

export function useLogActions(): LogsActionsValue {
  const ctx = useContext(LogsActionsContext)
  if (!ctx) throw new Error('useLogActions must be used within LogsProvider')
  return ctx
}
