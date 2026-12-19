import { useEffect } from 'react'
import { useBatchDemo } from '../../context/BatchDemoContext'
import { useLogActions } from '../../context/LogsContext'
import { subscribeQcPipelineLogs } from '../../services/qc/subscribeQcPipelineLogs'
import { vendorLoginLineToAppendLog } from '../../services/qc/qcPipelineLogging'
import { subscribeVendorLoginLogs } from '../../services/vendorSession/vendorSessionApi'

/**
 * Subscribes to Electron QC pipeline + vendor login streams and appends to the global Logs store.
 */
export function QcLogBridge() {
  const { appendLog } = useLogActions()
  const { status, currentBatchLabel } = useBatchDemo()

  useEffect(() => subscribeQcPipelineLogs(appendLog), [appendLog])

  useEffect(() => {
    if (status !== 'running' && status !== 'paused') return undefined
    return subscribeVendorLoginLogs((line) => {
      const input = vendorLoginLineToAppendLog(line)
      if (!input) return
      appendLog({
        ...input,
        batchLabel: input.batchLabel ?? currentBatchLabel ?? undefined,
      })
    })
  }, [appendLog, status, currentBatchLabel])

  return null
}