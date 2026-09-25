import { useState } from 'react'
import { Button, Paper, Typography } from '@mui/material'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import { PageFrame } from '../components/layout/PageFrame'

const sheets = [
  ['Passed', '—', 'Rows with PASS verdict'],
  ['Failed', '—', 'Rows with FAIL verdict'],
  ['Manual review', '—', 'Rows flagged for review'],
]

export function ExportPage() {
  const [toast, setToast] = useState('')
  return (
    <PageFrame
      title="Export"
      subtitle="Download the QC workbook after a batch completes."
      toast={toast}
      onToastClose={() => setToast('')}
      actions={
        <Button
          variant="contained"
          startIcon={<FileDownloadOutlinedIcon sx={{ fontSize: 16 }} />}
          onClick={() => setToast('QC_Report_batch.xlsx ready')}
          sx={{ height: 32, fontSize: '12px', borderRadius: 0.5, boxShadow: 'none' }}
        >
          Download workbook
        </Button>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        {sheets.map(([name, count, hint]) => (
          <Paper key={name} sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>{name.toUpperCase()}</Typography>
            <Typography sx={{ fontSize: '20px', fontWeight: 700, my: 0.4 }}>{count}</Typography>
            <Typography sx={{ fontSize: '12px', color: 'text.secondary' }}>{hint}</Typography>
          </Paper>
        ))}
      </div>
    </PageFrame>
  )
}
