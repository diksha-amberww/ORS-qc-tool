import type { QcPipelineLogPayload } from '../../electron'
import type { AppendLogInput, LogCategoryInput } from '../../types/log'
import { redactSecrets } from '../../utils/redactSecrets'

type AppendLog = (input: AppendLogInput) => void

/** Live QC pipeline events from the Electron main process → Logs page. */
export function subscribeQcPipelineLogs(appendLog: AppendLog): () => void {
  const api = typeof window !== 'undefined' ? window.electronAPI?.qc : undefined
  if (!api?.onPipelineLog) return () => {}

  return api.onPipelineLog((payload: QcPipelineLogPayload) => {
    if (!payload || typeof payload.message !== 'string') return
    const category = (payload.category ?? 'INFO') as LogCategoryInput
    appendLog({
      category,
      message: redactSecrets(payload.message),
      detail: payload.detail ? redactSecrets(payload.detail) : undefined,
      batchLabel: payload.batchLabel,
      at: payload.at,
    })
  })
}