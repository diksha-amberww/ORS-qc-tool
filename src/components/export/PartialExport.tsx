import { useBatchDemo } from '../../context/BatchDemoContext'
import { ExportBatchPanel } from './ExportBatchPanel'

export function PartialExport() {
  const { completed } = useBatchDemo()

  return (
    <ExportBatchPanel
      title="PARTIAL EXPORT"
      statusText={`${completed.length} finished`}
      rows={completed}
      exportEnabled={completed.length > 0}
      exportScope="partial"
    />
  )
}
