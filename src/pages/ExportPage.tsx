import { useEffect, useMemo, useState } from 'react'
import { Box, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { PageFrame } from '../components/layout/PageFrame'
import { ExportVendorIdentity, FullExport, PartialExport } from '../components/export'
import { QcVerdictChip } from '../components/status'
import { useBatchDemo } from '../context/BatchDemoContext'
import { useAppTheme } from '../theme'

/** Display-only cap for the export preview table — full `completed` remains exportable. */
const EXPORT_PREVIEW_LIMIT = 10

type StatusBoxDef = {
  key: 'pass' | 'fail' | 'manual'
  label: string
  count: number
  border: string
  bg: string
  value: string
}

function formatSpeedPerSku(startedAt: number | null, completedCount: number, now: number): string {
  if (!startedAt || completedCount <= 0) return '—'
  const elapsedMs = Math.max(now - startedAt, 1)
  const secondsPerSku = elapsedMs / completedCount / 1000
  if (secondsPerSku < 0.01) return '<0.01s / SKU'
  return `${secondsPerSku.toFixed(2)}s / SKU`
}

export function ExportPage() {
  const { completed, total, status, startedAt } = useBatchDemo()
  const { mode } = useAppTheme()
  const [now, setNow] = useState(() => Date.now())
  const isDark = mode === 'dark'

  useEffect(() => {
    if (status !== 'running') {
      setNow(Date.now())
      return
    }
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [status])

  const counts = useMemo(() => {
    let pass = 0
    let fail = 0
    let manual = 0
    for (const r of completed) {
      if (r.verdict === 'PASS') pass++
      else if (r.verdict === 'FAIL') fail++
      else manual++
    }
    return { pass, fail, manual }
  }, [completed])

  const remaining = Math.max(total - completed.length, 0)
  const speedLabel = formatSpeedPerSku(startedAt, completed.length, now)

  const previewRows = useMemo(
    () => [...completed].reverse().slice(0, EXPORT_PREVIEW_LIMIT),
    [completed],
  )

  const statusBoxes: StatusBoxDef[] = [
    {
      key: 'pass',
      label: 'PASS',
      count: counts.pass,
      border: 'success.main',
      bg: isDark ? 'background.paper' : 'rgba(34, 197, 94, 0.12)',
      value: 'success.main',
    },
    {
      key: 'manual',
      label: 'MANUAL REVIEW',
      count: counts.manual,
      border: 'warning.main',
      bg: isDark ? 'background.paper' : 'rgba(245, 158, 11, 0.14)',
      value: 'warning.main',
    },
    {
      key: 'fail',
      label: 'FAIL',
      count: counts.fail,
      border: 'error.main',
      bg: isDark ? 'background.paper' : 'rgba(239, 68, 68, 0.12)',
      value: 'error.main',
    },
  ]

  return (
    <PageFrame
      title="Export"
      subtitle="Partial · full batch · verdict filters"
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
          gap: 1.5,
        }}
      >
        <PartialExport />
        <ExportVendorIdentity />
        <FullExport />
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 1.5 }}>
        {statusBoxes.map((box) => (
          <Paper
            key={box.key}
            sx={{
              p: 1.75,
              borderRadius: 0.5,
              border: '1px solid',
              borderColor: box.border,
              bgcolor: box.bg,
            }}
          >
            <Typography
              sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', color: box.value }}
            >
              {box.label}
            </Typography>
            <Typography sx={{ fontSize: '22px', fontWeight: 700, color: box.value, mt: 0.25 }}>
              {box.count}
            </Typography>
          </Paper>
        ))}
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 1.5 }}>
        <Paper sx={{ p: 1.75, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
          <Typography sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>
            TOTAL SKU PROGRESS
          </Typography>
          <Typography sx={{ fontSize: '22px', fontWeight: 700, mt: 0.25, fontVariantNumeric: 'tabular-nums' }}>
            {completed.length} / {total}
          </Typography>
          <Typography sx={{ fontSize: '12px', color: 'text.secondary', mt: 0.5 }}>
            {remaining} remaining
          </Typography>
        </Paper>

        <Paper sx={{ p: 1.75, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
          <Typography sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>
            QC SPEED PER SKU
          </Typography>
          <Typography sx={{ fontSize: '22px', fontWeight: 700, mt: 0.25, fontVariantNumeric: 'tabular-nums' }}>
            {speedLabel}
          </Typography>
          <Typography sx={{ fontSize: '12px', color: 'text.secondary', mt: 0.5 }}>
            {status === 'running'
              ? 'Updating live'
              : status === 'done'
                ? 'Batch complete'
                : status === 'paused'
                  ? 'Paused'
                  : 'Waiting for QC'}
          </Typography>
        </Paper>
      </Box>

      <Box>
        <Typography sx={{ fontSize: '13px', fontWeight: 700, mb: 1 }}>
          Preview
          <Typography component="span" sx={{ fontSize: '12px', fontWeight: 400, color: 'text.secondary', ml: 1 }}>
            Showing up to {EXPORT_PREVIEW_LIMIT} of {completed.length} results
          </Typography>
        </Typography>
        <Paper sx={{ borderRadius: 0.5, border: '1px solid', borderColor: 'divider', overflow: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontSize: '11px', fontWeight: 700 }}>Verdict</TableCell>
                <TableCell sx={{ fontSize: '11px', fontWeight: 700 }}>Result ID</TableCell>
                <TableCell sx={{ fontSize: '11px', fontWeight: 700 }}>Identity</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {previewRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} sx={{ fontSize: '12px', color: 'text.secondary', py: 3 }}>
                    {status === 'running'
                      ? 'QC in progress — preview fills as results complete…'
                      : 'No QC results yet. Start a batch from Live Output.'}
                  </TableCell>
                </TableRow>
              )}
              {previewRows.map((result) => (
                <TableRow key={result.id}>
                  <TableCell>
                    <QcVerdictChip verdict={result.verdict} />
                  </TableCell>
                  <TableCell sx={{ fontSize: '12px', fontFamily: 'monospace' }}>{result.id}</TableCell>
                  <TableCell sx={{ fontSize: '12px' }}>
                    {result.identity.map((f) => f.value).filter(Boolean).join(' · ') || '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      </Box>
    </PageFrame>
  )
}
