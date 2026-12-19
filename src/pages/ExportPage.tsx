import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Box,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { PageFrame } from '../components/layout/PageFrame'
import { ExportVendorIdentity, FullExport, PartialExport } from '../components/export'
import { QcVerdictChip } from '../components/status'
import { useToast } from '../components/toast'
import { useBatchActions, useBatchDemo } from '../context/BatchDemoContext'
import { cleanActionButtonSx, useCleanButtonFlash } from '../hooks/useCleanButtonFlash'
import { clearQcUpload } from '../services/qcApi'
import { getLiveOutputPage } from '../services/qcLiveOutputApi'
import { useAppTheme } from '../theme'
import type { LiveOutputRowSummary } from '../types/qc'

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

function thinScrollbarSx(isDark: boolean) {
  return {
    scrollbarWidth: 'thin' as const,
    scrollbarColor: isDark ? 'rgba(82,82,91,0.85) transparent' : 'rgba(148,163,184,0.7) transparent',
    '&::-webkit-scrollbar': { width: 5, height: 5 },
    '&::-webkit-scrollbar-track': { background: 'transparent', marginBlock: 6 },
    '&::-webkit-scrollbar-thumb': {
      backgroundColor: isDark ? 'rgba(82,82,91,0.9)' : 'rgba(148,163,184,0.75)',
      borderRadius: 999,
      border: '1px solid transparent',
      backgroundClip: 'padding-box',
    },
    '&::-webkit-scrollbar-thumb:hover': {
      backgroundColor: isDark ? 'rgba(113,113,122,0.95)' : 'rgba(100,116,139,0.85)',
    },
    '&::-webkit-scrollbar-corner': { background: 'transparent' },
  }
}

const headCellSx = (isDark: boolean, border: string) =>
  ({
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'text.secondary',
    bgcolor: isDark ? '#141416' : '#ffffff',
    borderColor: border,
    py: 1.1,
    px: 1.25,
  }) as const

export function ExportPage() {
  const { totalCompletedCount, counts, total, status, startedAt, dataVersion } = useBatchDemo()
  const { reset } = useBatchActions()
  const { mode } = useAppTheme()
  const { showToast } = useToast()
  const { active: cleanButtonActive, pulse: pulseCleanButton } = useCleanButtonFlash()
  const [now, setNow] = useState(() => Date.now())
  const [cleaning, setCleaning] = useState(false)
  const [previewRows, setPreviewRows] = useState<LiveOutputRowSummary[]>([])
  const previewReqRef = useRef(0)
  const isDark = mode === 'dark'
  const border = isDark ? '#2a2a2a' : 'divider'

  const cleanButtonSx = useMemo(
    () =>
      cleanActionButtonSx(cleanButtonActive, {
        height: 32,
        fontSize: '12px',
        borderRadius: 0.5,
        minWidth: 0,
        px: 1.5,
      }),
    [cleanButtonActive],
  )

  useEffect(() => {
    if (status !== 'running') return
    const id = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [status])

  useEffect(() => {
    const reqId = ++previewReqRef.current
    void getLiveOutputPage({ page: 1, pageSize: EXPORT_PREVIEW_LIMIT, order: 'desc' }).then((res) => {
      if (reqId !== previewReqRef.current) return
      setPreviewRows(res.items)
    })
  }, [dataVersion])

  const remaining = Math.max(total - totalCompletedCount, 0)
  const speedLabel = formatSpeedPerSku(startedAt, totalCompletedCount, now)
  const progressTotal = total > 0 ? total : totalCompletedCount

  const handleClean = useCallback(() => {
    if (cleaning) return
    pulseCleanButton()
    setCleaning(true)
    void (async () => {
      try {
        await clearQcUpload()
        await reset()
        setPreviewRows([])
        showToast('Export data cleared — batch reset', 'info')
      } finally {
        setCleaning(false)
      }
    })()
  }, [cleaning, pulseCleanButton, reset, showToast])

  const statusBoxes: StatusBoxDef[] = [
    {
      key: 'pass',
      label: 'PASS',
      count: counts.pass,
      border: 'success.main',
      bg: isDark ? '#141416' : 'rgba(34, 197, 94, 0.12)',
      value: 'success.main',
    },
    {
      key: 'manual',
      label: 'MANUAL REVIEW',
      count: counts.manual,
      border: 'warning.main',
      bg: isDark ? '#141416' : 'rgba(245, 158, 11, 0.14)',
      value: 'warning.main',
    },
    {
      key: 'fail',
      label: 'FAIL',
      count: counts.fail,
      border: 'error.main',
      bg: isDark ? '#141416' : 'rgba(239, 68, 68, 0.12)',
      value: 'error.main',
    },
  ]

  return (
    <PageFrame
      title="Export"
      subtitle="Partial · full batch · verdict filters. Clean clears finished rows from Live Output and export."
      actions={
        <Button
          variant="outlined"
          color="primary"
          onClick={handleClean}
          disabled={cleaning || (totalCompletedCount === 0 && status === 'idle')}
          sx={cleanButtonSx}
        >
          Clean
        </Button>
      }
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) minmax(140px, 0.55fr) minmax(0, 1fr)' },
          gap: 1.5,
          alignItems: 'stretch',
        }}
      >
        <PartialExport />
        <ExportVendorIdentity />
        <FullExport />
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 1.25,
          '@media (max-width: 720px)': {
            gridTemplateColumns: '1fr',
          },
        }}
      >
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
              sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', color: box.value }}
            >
              {box.label}
            </Typography>
            <Typography sx={{ fontSize: '28px', fontWeight: 800, lineHeight: 1.15, color: box.value, mt: 0.35 }}>
              {box.count}
            </Typography>
          </Paper>
        ))}
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
          gap: 1.25,
        }}
      >
        <Paper
          sx={{
            p: 1.75,
            borderRadius: 0.5,
            border: '1px solid',
            borderColor: border,
            bgcolor: isDark ? '#141416' : '#ffffff',
          }}
        >
          <Typography sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', color: 'text.secondary' }}>
            TOTAL SKU PROGRESS
          </Typography>
          <Typography sx={{ fontSize: '26px', fontWeight: 800, mt: 0.35, fontVariantNumeric: 'tabular-nums' }}>
            {totalCompletedCount} / {progressTotal}
          </Typography>
          <Typography sx={{ fontSize: '12px', color: 'text.secondary', mt: 0.5 }}>
            {remaining} remaining
          </Typography>
        </Paper>

        <Paper
          sx={{
            p: 1.75,
            borderRadius: 0.5,
            border: '1px solid',
            borderColor: border,
            bgcolor: isDark ? '#141416' : '#ffffff',
          }}
        >
          <Typography sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', color: 'text.secondary' }}>
            QC SPEED PER SKU
          </Typography>
          <Typography sx={{ fontSize: '26px', fontWeight: 800, mt: 0.35, fontVariantNumeric: 'tabular-nums' }}>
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
            Showing up to {EXPORT_PREVIEW_LIMIT} of {totalCompletedCount} results
          </Typography>
        </Typography>
        <Paper
          sx={{
            borderRadius: 0.5,
            border: '1px solid',
            borderColor: border,
            bgcolor: isDark ? '#141416' : '#ffffff',
            overflow: 'auto',
            maxHeight: 360,
            ...thinScrollbarSx(isDark),
          }}
        >
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                {['Verdict', 'Result ID', 'Identity'].map((col) => (
                  <TableCell key={col} sx={headCellSx(isDark, border)}>
                    {col}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {previewRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} sx={{ fontSize: '12px', color: 'text.secondary', py: 3, borderColor: border }}>
                    {status === 'running'
                      ? 'QC in progress — preview fills as results complete…'
                      : 'No QC results yet. Start a batch from Upload.'}
                  </TableCell>
                </TableRow>
              )}
              {previewRows.map((result, rowIndex) => (
                <TableRow
                  key={result.id}
                  sx={{
                    bgcolor:
                      rowIndex % 2 === 1
                        ? isDark
                          ? 'rgba(255,255,255,0.02)'
                          : 'rgba(15,23,42,0.025)'
                        : 'transparent',
                  }}
                >
                  <TableCell sx={{ borderColor: border, py: 0.9, px: 1.25 }}>
                    <QcVerdictChip verdict={result.verdict} />
                  </TableCell>
                  <TableCell
                    sx={{
                      fontSize: '11.5px',
                      fontFamily: 'monospace',
                      borderColor: border,
                      py: 0.9,
                      px: 1.25,
                    }}
                  >
                    {result.id}
                  </TableCell>
                  <TableCell sx={{ fontSize: '12px', borderColor: border, py: 0.9, px: 1.25 }}>
                    {result.identitySummary || '—'}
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
