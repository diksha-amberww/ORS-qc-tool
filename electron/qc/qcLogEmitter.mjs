const REDACT =
  /(?:sk-ant-[a-zA-Z0-9_-]{8,}|sk-[a-zA-Z0-9_-]{8,}|Atz[ar]\|[A-Za-z0-9_\-./+=]+|xox[baprs]-\S+|Bearer\s+\S+|password[=:]\s*\S+|api[_-]?key[=:]\s*\S+)/gi

/**
 * @param {string} text
 */
export function redactQcLogText(text) {
  return String(text ?? '').replace(REDACT, '[redacted]')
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
  return function emit(input) {
    if (!input || typeof input.message !== 'string') return
    if (!webContents || webContents.isDestroyed()) return
    const message = redactQcLogText(input.message).trim()
    if (!message) return

    const category =
      (input.category || 'INFO').toString().trim().toUpperCase() || 'INFO'
    const detail = input.detail ? redactQcLogText(input.detail).trim() : undefined
    const batchLabel = (input.batchLabel ?? defaults.batchLabel)?.trim() || undefined

    try {
      webContents.send('qc:pipelineLog', {
        at: typeof input.at === 'number' ? input.at : Date.now(),
        category,
        message,
        detail: detail || undefined,
        batchLabel,
      })
    } catch {
      // ignore destroyed renderer
    }
  }
}