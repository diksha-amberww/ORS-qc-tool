import { useMemo, useState } from 'react'
import { Alert, Box, Button, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { PageFrame } from '../components/layout/PageFrame'
import { Pagination, getPageItemRange, DEFAULT_PAGE_SIZE_OPTIONS } from '../components/pagination'
import { useBatchDemo } from '../context/BatchDemoContext'
import { useErrorEngine } from '../context/ErrorEngineContext'
import { ComparisonDialog } from '../components/compare/ComparisonDialog'
import { QcControlBar, liveOutputControlBtnSx } from '../components/live/QcControlBar'
import { QcVerdictChip } from '../components/status'
import type { QcIdentityField, QcResult } from '../types/qc'

const PAGE_SIZE_OPTIONS = [...DEFAULT_PAGE_SIZE_OPTIONS]
const DEFAULT_PAGE_SIZE = 25

/** Collect identity column definitions from completed results (order preserved from first row). */
function collectIdentityColumns(results: QcResult[]): QcIdentityField[] {
  const seen = new Map<string, QcIdentityField>()
  for (const result of results) {
    for (const field of result.identity) {
      if (!seen.has(field.key)) {
        seen.set(field.key, { key: field.key, label: field.label, value: '' })
      }
    }
  }
  return [...seen.values()]
}

function identityValue(result: QcResult, key: string): string {
  return result.identity.find((f) => f.key === key)?.value ?? '—'
}

export function LiveOutputPage() {
  const { completed, total, status, pause, resume, stop, reset } = useBatchDemo()
  const { phase, statusMessage } = useErrorEngine()
  const [viewResult, setViewResult] = useState<QcResult | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)

  const identityColumns = useMemo(() => collectIdentityColumns(completed), [completed])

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

  /** Newest-first view order — does not mutate `completed`. */
  const displayOrder = useMemo(() => [...completed].reverse(), [completed])
  const { start: rangeStart, end: rangeEnd } = getPageItemRange(page, pageSize, displayOrder.length)
  const visibleRows = displayOrder.slice(rangeStart, rangeEnd)

  const colSpan = 1 + Math.max(identityColumns.length, 1) + 1

  return (
    <PageFrame
      title="Live output"
      subtitle="QC results stream in as each product finishes. Comparison fields adapt to the vendor tool."
      actions={
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button variant="outlined" onClick={() => void reset()} sx={liveOutputControlBtnSx}>
            Reset
          </Button>
          <QcControlBar
            status={status}
            allowStart={false}
            onStart={() => {}}
            onPause={() => void pause()}
            onResume={() => void resume()}
            onStop={() => void stop()}
          />
        </Box>
      }
    >
      {statusMessage && phase !== 'idle' && (
        <Alert
          severity={
            phase === 'recovery_failed' ? 'error' : phase === 'recovered' ? 'success' : 'warning'
          }
          sx={{ borderRadius: 0.5, '& .MuiAlert-message': { fontSize: '12px', fontWeight: 600 } }}
        >
          {statusMessage}
        </Alert>
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 1.5 }}>
        {[
          ['Passed', counts.pass, 'success.main'],
          ['Failed', counts.fail, 'error.main'],
          ['Manual review', counts.manual, 'warning.main'],
          ['Progress', `${completed.length} / ${total}`, 'text.primary'],
        ].map(([label, value, color]) => (
          <Paper key={String(label)} sx={{ p: 1.5, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>
              {String(label).toUpperCase()}
            </Typography>
            <Typography sx={{ fontSize: '20px', fontWeight: 700, color: color as string }}>{value}</Typography>
          </Paper>
        ))}
      </Box>

      <Paper sx={{ borderRadius: 0.5, border: '1px solid', borderColor: 'divider', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <Box sx={{ flex: 1, overflow: 'auto' }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontSize: '11px', fontWeight: 700 }}>Verdict</TableCell>
                {identityColumns.length > 0 ? (
                  identityColumns.map((col) => (
                    <TableCell key={col.key} sx={{ fontSize: '11px', fontWeight: 700 }}>
                      {col.label}
                    </TableCell>
                  ))
                ) : (
                  <TableCell sx={{ fontSize: '11px', fontWeight: 700 }}>Product</TableCell>
                )}
                <TableCell sx={{ fontSize: '11px', fontWeight: 700 }} />
              </TableRow>
            </TableHead>
            <TableBody>
              {completed.length === 0 && (
                <TableRow>
                  <TableCell colSpan={colSpan} sx={{ fontSize: '12px', color: 'text.secondary', py: 3 }}>
                    {status === 'running'
                      ? 'QC in progress — waiting for the first result…'
                      : 'Press START to begin QC. Results appear here one by one.'}
                  </TableCell>
                </TableRow>
              )}
              {visibleRows.map((result) => (
                <TableRow key={result.id} className="animate-fade-in">
                  <TableCell>
                    <QcVerdictChip verdict={result.verdict} />
                  </TableCell>
                  {identityColumns.length > 0 ? (
                    identityColumns.map((col) => (
                      <TableCell
                        key={col.key}
                        sx={{
                          fontSize: '12px',
                          fontFamily: col.key === 'reference' ? 'inherit' : 'monospace',
                        }}
                      >
                        {identityValue(result, col.key)}
                      </TableCell>
                    ))
                  ) : (
                    <TableCell sx={{ fontSize: '12px' }}>{result.id}</TableCell>
                  )}
                  <TableCell align="right">
                    <Button
                      variant="outlined"
                      onClick={() => setViewResult(result)}
                      sx={liveOutputControlBtnSx}
                    >
                      View
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        <Pagination
          totalItems={displayOrder.length}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageSizeChange={(next) => {
            setPageSize(next)
            setPage(1)
          }}
          boundaryCount={3}
        />
      </Paper>

      <ComparisonDialog open={Boolean(viewResult)} result={viewResult} onClose={() => setViewResult(null)} />
    </PageFrame>
  )
}
