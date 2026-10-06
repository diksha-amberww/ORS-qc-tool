import { useEffect, useMemo, useState } from 'react'
import {
  Box,
  Chip,
  LinearProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import SpeedOutlinedIcon from '@mui/icons-material/SpeedOutlined'
import TrendingUpOutlinedIcon from '@mui/icons-material/TrendingUpOutlined'
import { PageFrame } from '../components/layout/PageFrame'
import { ExportVendorIdentity, FullExport, PartialExport } from '../components/export'
import { QcVerdictChip } from '../components/status'
import { useBatchDemo } from '../context/BatchDemoContext'
import { useAppTheme } from '../theme'

const EXPORT_PREVIEW_LIMIT = 10

function formatSpeedPerSku(startedAt: number | null, completedCount: number, now: number): string {
  if (!startedAt || completedCount <= 0) return '—'
  const elapsedMs = Math.max(now - startedAt, 1)
  const secondsPerSku = elapsedMs / completedCount / 1000
  if (secondsPerSku < 0.01) return '<0.01s / SKU'
  return `${secondsPerSku.toFixed(2)}s / SKU`
}

type VerdictStat = {
  key: 'pass' | 'fail' | 'manual'
  label: string
  count: number
  tone: string
  glow: string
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
  const progressPct = total > 0 ? Math.min(100, (completed.length / total) * 100) : 0

  const previewRows = useMemo(
    () => [...completed].reverse().slice(0, EXPORT_PREVIEW_LIMIT),
    [completed],
  )

  const verdictStats: VerdictStat[] = [
    {
      key: 'pass',
      label: 'Pass',
      count: counts.pass,
      tone: isDark ? '#4ade80' : '#16a34a',
      glow: isDark ? 'rgba(34,197,94,0.15)' : 'rgba(34,197,94,0.12)',
    },
    {
      key: 'manual',
      label: 'Manual review',
      count: counts.manual,
      tone: isDark ? '#fbbf24' : '#d97706',
      glow: isDark ? 'rgba(245,158,11,0.14)' : 'rgba(245,158,11,0.12)',
    },
    {
      key: 'fail',
      label: 'Fail',
      count: counts.fail,
      tone: isDark ? '#f87171' : '#dc2626',
      glow: isDark ? 'rgba(239,68,68,0.14)' : 'rgba(239,68,68,0.1)',
    },
  ]

  const panelBg = isDark ? '#121214' : '#f8fafc'
  const previewShellBg = isDark
    ? 'linear-gradient(180deg, rgba(22,22,24,0.98) 0%, rgba(12,12,13,0.98) 100%)'
    : 'linear-gradient(180deg, #ffffff 0%, #f1f5f9 100%)'

  const statusHint =
    status === 'running'
      ? 'Updating live'
      : status === 'done'
        ? 'Batch complete'
        : status === 'paused'
          ? 'Paused'
          : 'Waiting for QC'

  return (
    <PageFrame
      title="Export"
      subtitle="Quick CSV/Excel downloads with verdict filters · partial or full batch"
    >
      <ExportVendorIdentity />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: '1.4fr 1fr' },
          gap: 2,
        }}
      >
        <Box
          sx={{
            borderRadius: 2,
            border: '1px solid',
            borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
            bgcolor: isDark ? 'rgba(255,255,255,0.02)' : 'rgba(255,255,255,0.85)',
            p: 2,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
            <TrendingUpOutlinedIcon sx={{ fontSize: 18, color: 'primary.main' }} />
            <Typography sx={{ fontSize: '13px', fontWeight: 650, letterSpacing: '-0.01em' }}>
              Batch overview
            </Typography>
          </Box>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 1.25,
              mb: 2,
            }}
          >
            {verdictStats.map((stat) => (
              <Box
                key={stat.key}
                sx={{
                  p: 1.5,
                  borderRadius: 2,
                  bgcolor: stat.glow,
                  border: '1px solid',
                  borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)',
                }}
              >
                <Typography sx={{ fontSize: '11px', fontWeight: 600, color: stat.tone }}>
                  {stat.label}
                </Typography>
                <Typography
                  sx={{
                    fontSize: '26px',
                    fontWeight: 700,
                    lineHeight: 1.1,
                    mt: 0.35,
                    color: stat.tone,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {stat.count}
                </Typography>
              </Box>
            ))}
          </Box>

          <Box sx={{ mb: 1 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.75 }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 600, color: 'text.secondary' }}>
                SKU progress
              </Typography>
              <Typography
                sx={{ fontSize: '11px', fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: 'text.primary' }}
              >
                {completed.length} / {total}
              </Typography>
            </Box>
            <LinearProgress
              variant="determinate"
              value={progressPct}
              sx={{
                height: 6,
                borderRadius: 999,
                bgcolor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
                '& .MuiLinearProgress-bar': { borderRadius: 999 },
              }}
            />
            <Typography sx={{ fontSize: '11px', color: 'text.secondary', mt: 0.75 }}>
              {remaining} remaining
            </Typography>
          </Box>

          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
              px: 1.5,
              py: 1.25,
              borderRadius: 2,
              border: '1px solid',
              borderColor: 'divider',
              bgcolor: isDark ? 'rgba(0,0,0,0.2)' : 'rgba(15,23,42,0.03)',
            }}
          >
            <Box
              sx={{
                width: 32,
                height: 32,
                borderRadius: 1.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)',
                color: 'text.secondary',
              }}
            >
              <SpeedOutlinedIcon sx={{ fontSize: 18 }} />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.06em', color: 'text.secondary' }}>
                QC SPEED
              </Typography>
              <Typography sx={{ fontSize: '18px', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {speedLabel}
              </Typography>
            </Box>
            <Chip size="small" label={statusHint} variant="outlined" sx={{ fontSize: '10px' }} />
          </Box>
        </Box>

        <Box
          sx={{
            display: 'grid',
            gridTemplateRows: '1fr 1fr',
            gap: 1.5,
            minHeight: { lg: 280 },
          }}
        >
          <PartialExport />
          <FullExport />
        </Box>
      </Box>

      <Box
        sx={{
          borderRadius: 2.5,
          border: '1px solid',
          borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
          background: previewShellBg,
          overflow: 'hidden',
          boxShadow: isDark ? '0 24px 48px rgba(0,0,0,0.35)' : '0 16px 40px rgba(15,23,42,0.08)',
        }}
      >
        <Box
          sx={{
            px: 2.5,
            py: 2,
            borderBottom: '1px solid',
            borderColor: 'divider',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
            bgcolor: panelBg,
          }}
        >
          <Box>
            <Typography sx={{ fontSize: '15px', fontWeight: 650, letterSpacing: '-0.02em' }}>
              Results preview
            </Typography>
            <Typography sx={{ fontSize: '12px', color: 'text.secondary', mt: 0.35 }}>
              Latest {EXPORT_PREVIEW_LIMIT} of {completed.length} completed rows
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
            <Chip size="small" label={`${counts.pass} pass`} color="success" variant="outlined" />
            <Chip size="small" label={`${counts.manual} manual`} color="warning" variant="outlined" />
            <Chip size="small" label={`${counts.fail} fail`} color="error" variant="outlined" />
          </Stack>
        </Box>

        <Box sx={{ overflow: 'auto', bgcolor: isDark ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.5)' }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                {['Verdict', 'Result ID', 'Identity'].map((col) => (
                  <TableCell
                    key={col}
                    sx={{
                      fontSize: '10px',
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      color: 'text.secondary',
                      bgcolor: isDark ? '#1a1a1d' : '#f1f5f9',
                      borderColor: 'divider',
                      py: 1.25,
                    }}
                  >
                    {col}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {previewRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} sx={{ border: 0, py: 6, textAlign: 'center' }}>
                    <Typography sx={{ fontSize: '13px', fontWeight: 500, mb: 0.5 }}>
                      {status === 'running' ? 'QC in progress' : 'No results to preview yet'}
                    </Typography>
                    <Typography sx={{ fontSize: '12px', color: 'text.secondary', maxWidth: 400, mx: 'auto' }}>
                      {status === 'running'
                        ? 'Preview updates as each SKU finishes.'
                        : 'Start a batch from Upload or Live Output, then export from here.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
              {previewRows.map((result, rowIndex) => (
                <TableRow
                  key={result.id}
                  sx={{
                    bgcolor:
                      rowIndex % 2 === 0
                        ? 'transparent'
                        : isDark
                          ? 'rgba(255,255,255,0.02)'
                          : 'rgba(15,23,42,0.02)',
                  }}
                >
                  <TableCell sx={{ borderColor: 'divider', py: 1.1 }}>
                    <QcVerdictChip verdict={result.verdict} />
                  </TableCell>
                  <TableCell
                    sx={{
                      fontSize: '12px',
                      fontFamily: 'ui-monospace, monospace',
                      borderColor: 'divider',
                      py: 1.1,
                    }}
                  >
                    {result.id}
                  </TableCell>
                  <TableCell sx={{ fontSize: '12px', borderColor: 'divider', py: 1.1 }}>
                    {result.identity.map((f) => f.value).filter(Boolean).join(' · ') || '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      </Box>
    </PageFrame>
  )
}
