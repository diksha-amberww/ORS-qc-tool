import { useBatchDemo } from '../../context/BatchDemoContext'
import { ExportBatchPanel } from './ExportBatchPanel'

export function FullExport() {
  const { completed, total } = useBatchDemo()
  const batchComplete = total > 0 && completed.length >= total

  const statusText = batchComplete
    ? `${completed.length} / ${total}`
    : `${completed.length} / ${total > 0 ? total : '—'} · finish batch to unlock`

  return (
    <ExportBatchPanel
      title="FULL EXPORT"
      statusText={statusText}
      rows={completed}
      exportEnabled={batchComplete}
      exportScope="full"
    />
  )
}
