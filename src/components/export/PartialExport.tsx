import { useBatchDemo } from '../../context/BatchDemoContext'
import { useQcToolVendorDisplayName } from '../../context/QcToolConfigContext'
import { ExportBatchPanel } from './ExportBatchPanel'

export function PartialExport() {
  const { totalCompletedCount, counts, total } = useBatchDemo()
  const vendorDisplayName = useQcToolVendorDisplayName()

  return (
    <ExportBatchPanel
      title="Partial export"
      statusText={`${totalCompletedCount} finished`}
      counts={counts}
      totalCount={totalCompletedCount}
      batchTotal={total}
      vendorDisplayName={vendorDisplayName}
      exportEnabled={totalCompletedCount > 0}
      exportScope="partial"
    />
  )
}
