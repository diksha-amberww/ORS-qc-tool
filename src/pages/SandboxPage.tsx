import { useState } from 'react'
import { Button, Chip, Paper, TextField, Typography } from '@mui/material'
import { PageFrame } from '../components/layout/PageFrame'

export function SandboxPage() {
  const [input, setInput] = useState('REF001\tSKU-A1\tB08AB1CD2E')
  const [result, setResult] = useState<'idle' | 'pass' | 'fail' | 'manual'>('idle')
  const [toast, setToast] = useState('')

  return (
    <PageFrame
      title="Sandbox"
      subtitle="One row: Reference ID, Vendor SKU, Amazon ASIN (tab-separated)."
      toast={toast}
      onToastClose={() => setToast('')}
      actions={
        <Button
          variant="contained"
          onClick={() => {
            const manual = input.includes('MANUAL')
            const fail = !manual && input.includes('FAIL')
            setResult(manual ? 'manual' : fail ? 'fail' : 'pass')
            setToast('Sandbox run logged')
          }}
          sx={{ height: 32, fontSize: '12px', borderRadius: 0.5, boxShadow: 'none' }}
        >
          Run one row
        </Button>
      }
    >
      <TextField
        multiline
        minRows={4}
        fullWidth
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Reference_ID    Vendor_SKU    Amazon_ASIN"
        sx={{ '& .MuiInputBase-root': { fontFamily: 'monospace', fontSize: '12px', borderRadius: 0.5 } }}
      />
      <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography sx={{ fontSize: '13px' }}>Result appears in Logs.</Typography>
        <Chip
          label={result === 'idle' ? 'NOT RUN' : result === 'pass' ? 'PASS' : result === 'fail' ? 'FAIL' : 'MANUAL REVIEW'}
          color={result === 'pass' ? 'success' : result === 'fail' ? 'error' : result === 'manual' ? 'warning' : 'default'}
          size="small"
          sx={{ height: 22, fontWeight: 700, borderRadius: 0.5 }}
        />
      </Paper>
    </PageFrame>
  )
}
