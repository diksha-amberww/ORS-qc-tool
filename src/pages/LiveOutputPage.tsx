import { useMemo, useState } from 'react'
import { Box, Button, Chip, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { PageFrame } from '../components/layout/PageFrame'
import { useBatchDemo } from '../context/BatchDemoContext'
import { ComparisonDialog } from '../components/compare/ComparisonDialog'
import type { SampleQcRow, Verdict } from '../data/sampleBatch'

function verdictColor(v: Verdict): 'success' | 'error' | 'warning' {
  if (v === 'PASS') return 'success'
  if (v === 'FAIL') return 'error'
  return 'warning'
}

export function LiveOutputPage() {
  const { completed, total, running, start, reset } = useBatchDemo()
  const [viewRow, setViewRow] = useState<SampleQcRow | null>(null)

  const counts = useMemo(() => {
    let pass = 0
    let fail = 0
    let manual = 0
    completed.forEach((r) => {
      if (r.verdict === 'PASS') pass++
      else if (r.verdict === 'FAIL') fail++
      else manual++
    })
    return { pass, fail, manual }
  }, [completed])

  return (
    <PageFrame
      title="Live output"
      subtitle="Results stream in as each SKU finishes QC. Switch tabs without losing this run."
      actions={
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button variant="outlined" size="small" onClick={reset} sx={{ height: 32, fontSize: '12px', borderRadius: 0.5 }}>
            Reset
          </Button>
          <Button variant="contained" size="small" onClick={start} disabled={running} sx={{ height: 32, fontSize: '12px', borderRadius: 0.5, boxShadow: 'none' }}>
            {running ? 'Running…' : 'Run batch'}
          </Button>
          <Chip
            label={running ? 'RUNNING' : completed.length === total ? 'DONE' : 'IDLE'}
            size="small"
            color={running ? 'primary' : 'default'}
            sx={{ height: 22, fontSize: '10.5px', fontWeight: 700, borderRadius: 0.5 }}
          />
        </Box>
      }
    >
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 1.5 }}>
        {[
          ['Passed', counts.pass, 'success.main'],
          ['Failed', counts.fail, 'error.main'],
          ['Manual review', counts.manual, 'warning.main'],
          ['Progress', `${completed.length} / ${total}`, 'text.primary'],
        ].map(([label, value, color]) => (
          <Paper key={String(label)} sx={{ p: 1.5, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>{String(label).toUpperCase()}</Typography>
            <Typography sx={{ fontSize: '20px', fontWeight: 700, color: color as string }}>{value}</Typography>
          </Paper>
        ))}
      </Box>

      <Paper sx={{ borderRadius: 0.5, border: '1px solid', borderColor: 'divider', flex: 1, overflow: 'auto' }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              {['Verdict', 'Reference', 'Vendor SKU', 'ASIN', ''].map((h) => (
                <TableCell key={h || 'action'} sx={{ fontSize: '11px', fontWeight: 700 }}>{h}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {completed.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} sx={{ fontSize: '12px', color: 'text.secondary', py: 3 }}>
                  Waiting for QC rows…
                </TableCell>
              </TableRow>
            )}
            {[...completed].reverse().map((row) => (
              <TableRow key={row.referenceId}>
                <TableCell>
                  <Chip label={row.verdict.replace('_', ' ')} size="small" color={verdictColor(row.verdict)} sx={{ height: 20, fontSize: '9.5px', fontWeight: 700, borderRadius: 0.5 }} />
                </TableCell>
                <TableCell sx={{ fontSize: '12px' }}>{row.referenceId}</TableCell>
                <TableCell sx={{ fontSize: '12px', fontFamily: 'monospace' }}>{row.vendorSku}</TableCell>
                <TableCell sx={{ fontSize: '12px', fontFamily: 'monospace' }}>{row.amazonAsin}</TableCell>
                <TableCell align="right">
                  <Button size="small" onClick={() => setViewRow(row)} sx={{ minWidth: 0, fontSize: '11px', fontWeight: 600 }}>
                    View
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>

      <ComparisonDialog open={Boolean(viewRow)} row={viewRow} onClose={() => setViewRow(null)} />
    </PageFrame>
  )
}
