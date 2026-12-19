import { getDefaultQcLiveOutputDb } from '../qcLiveOutputDb.mjs'

const REDACT =
  /(?:sk-ant-[a-zA-Z0-9_-]{8,}|sk-[a-zA-Z0-9_-]{8,}|Atz[ar]\|[A-Za-z0-9_\-./+=]+|xox[baprs]-\S+|Bearer\s+\S+|password[=:]\s*\S+|api[_-]?key[=:]\s*\S+)/gi

const FLUSH_INTERVAL_MS = 150
const FLUSH_BATCH_SIZE = 50

let logSeq = 0
let pendingLogs = []
let flushTimer = null
let activeWebContents = null

/**
 * @param {string} text
 */
export function redactQcLogText(text) {
  return String(text ?? '').replace(REDACT, '[redacted]')
}

async function flushLogsToDb() {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (pendingLogs.length === 0) return
  const batch = pendingLogs
  pendingLogs = []
  try {
    const db = await getDefaultQcLiveOutputDb()
    const inserted = db.appendLogs(batch)
    if (inserted > 0 && activeWebContents && !activeWebContents.isDestroyed()) {
      try {
        activeWebContents.send('qcLogs:flushed', { inserted })
      } catch {
        // ignore destroyed renderer
      }
    }
  } catch (err) {
    console.error('[qcLogEmitter] Failed to flush logs to SQLite:', err)
  }
}

function scheduleFlush() {
  if (pendingLogs.length >= FLUSH_BATCH_SIZE) {
    void flushLogsToDb()
    return
  }
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      void flushLogsToDb()
    }, FLUSH_INTERVAL_MS)
  }
}

/**
 * @typedef {{ category?: string, message: string, detail?: string, batchLabel?: string, at?: number }} QcPipelineLogInput
 */

/**
 * @param {import('electron').WebContents | null | undefined} webContents
 * @param {{ batchLabel?: string }} [defaults]
 * @returns {(input: QcPipelineLogInput) => void}
 */
export function createQcLogEmitter(webContents, defaults = {}) {
  if (webContents && !webContents.isDestroyed()) {
    activeWebContents = webContents
  }
  return function emit(input) {
    if (!input || typeof input.message !== 'string') return
    const message = redactQcLogText(input.message).trim()
    if (!message) return

    const category =
      (input.category || 'INFO').toString().trim().toUpperCase() || 'INFO'
    const detail = input.detail ? redactQcLogText(input.detail).trim() : undefined
    const batchLabel = (input.batchLabel ?? defaults.batchLabel)?.trim() || undefined
    const at = typeof input.at === 'number' ? input.at : Date.now()
    logSeq += 1

    pendingLogs.push({
      id: `log-${at}-${logSeq}`,
      at,
      category,
      message,
      detail: detail || undefined,
      batchLabel,
    })
    scheduleFlush()
  }
}
