import { useBatchDemo } from '../../context/BatchDemoContext'
import { useQcToolVendorDisplayName } from '../../context/QcToolConfigContext'
import { ExportBatchPanel } from './ExportBatchPanel'

export function FullExport() {
  const { completed, total, batchCompletedCount, status } = useBatchDemo()
  const vendorDisplayName = useQcToolVendorDisplayName()
  const batchInFlight = status === 'running' || status === 'paused'
  const batchComplete =
    completed.length > 0 &&
    !batchInFlight &&
    (total <= 0 || batchCompletedCount >= total)

  const statusText = batchComplete
    ? `${completed.length} saved result${completed.length === 1 ? '' : 's'}`
    : batchInFlight
      ? `${batchCompletedCount} / ${total > 0 ? total : '—'} · finish batch to unlock`
      : `${completed.length} saved · run QC to unlock`

  return (
    <ExportBatchPanel
      title="Full export"
      statusText={statusText}
      rows={completed}
      batchTotal={completed.length > 0 ? completed.length : total}
      vendorDisplayName={vendorDisplayName}
      exportEnabled={batchComplete}
      exportScope="full"
    />
  )
}
