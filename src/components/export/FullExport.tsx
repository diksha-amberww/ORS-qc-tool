import { useBatchDemo } from '../../context/BatchDemoContext'
import { useQcToolVendorDisplayName } from '../../context/QcToolConfigContext'
import { ExportBatchPanel } from './ExportBatchPanel'

export function FullExport() {
  const { totalCompletedCount, counts, total, batchCompletedCount, status } = useBatchDemo()
  const vendorDisplayName = useQcToolVendorDisplayName()
  const batchInFlight = status === 'running' || status === 'paused'
  const batchComplete =
    totalCompletedCount > 0 &&
    !batchInFlight &&
    (total <= 0 || batchCompletedCount >= total)

  const statusText = batchComplete
    ? `${totalCompletedCount} saved result${totalCompletedCount === 1 ? '' : 's'}`
    : batchInFlight
      ? `${batchCompletedCount} / ${total > 0 ? total : '—'} · finish batch to unlock`
      : `${totalCompletedCount} saved · run QC to unlock`

  return (
    <ExportBatchPanel
      title="Full export"
      statusText={statusText}
      counts={counts}
      totalCount={totalCompletedCount}
      batchTotal={totalCompletedCount > 0 ? totalCompletedCount : total}
      vendorDisplayName={vendorDisplayName}
      exportEnabled={batchComplete}
      exportScope="full"
    />
  )
}
