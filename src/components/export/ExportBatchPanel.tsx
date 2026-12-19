import { useCallback, useState } from 'react'
import { Box, Button, CircularProgress, Typography } from '@mui/material'
import { useAppTheme } from '../../theme'
import { useToast } from '../toast'
import { exportQcBatch } from '../../services/qcExportApi'
import { getBrowserFallbackResults } from '../../services/qcLiveOutputApi'
import type { LiveOutputStats } from '../../types/qc'
import { isElectronDesktop } from '../../utils/electronBridge'
import type { ExportVerdictFilter } from '../../utils/qcExport'

const EXPORT_FORMAT_STORAGE_KEY = 'grand_qc_export_format'

function readDefaultExportFormat(): 'csv' | 'xlsx' {
  try {
    const stored = localStorage.getItem(EXPORT_FORMAT_STORAGE_KEY)
    return stored === 'csv' ? 'csv' : 'xlsx'
  } catch {
    return 'xlsx'
  }
}

type ExportScope = 'partial' | 'full'

const PRIMARY_FILTERS: { key: ExportVerdictFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pass', label: 'Pass' },
  { key: 'fail', label: 'Fail' },
  { key: 'manual', label: 'Manual' },
]

type ExportBatchPanelProps = {
  title: string
  statusText: string
  counts: LiveOutputStats['counts']
  totalCount: number
  batchTotal: number
  vendorDisplayName?: string
  exportEnabled: boolean
  exportScope: ExportScope
}

function filterButtonSx(selected: boolean, isDark: boolean, border: string) {
  return {
    minHeight: 28,
    px: 1.1,
    py: 0.35,
    fontSize: '11px',
    fontWeight: selected ? 700 : 600,
    lineHeight: 1.2,
    borderRadius: 0.5,
    border: '1px solid',
    borderColor: selected ? 'primary.main' : border,
    color: selected ? 'primary.main' : 'text.secondary',
    bgcolor: selected
      ? isDark
        ? 'rgba(59,130,246,0.14)'
        : 'rgba(59,130,246,0.08)'
      : 'transparent',
    boxShadow: 'none',
    textTransform: 'none' as const,
    transition: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease',
    '&:hover': {
      borderColor: selected ? 'primary.main' : border,
      bgcolor: selected
        ? isDark
          ? 'rgba(59,130,246,0.2)'
          : 'rgba(59,130,246,0.12)'
        : isDark
          ? 'rgba(255,255,255,0.04)'
          : 'rgba(15,23,42,0.04)',
    },
  }
}

function exportActionBtnSx(isDark: boolean, border: string) {
  return {
    flex: 1,
    minWidth: 0,
    height: 40,
    fontSize: '12px',
    fontWeight: 600,
    borderRadius: 0.5,
    boxShadow: 'none',
    textTransform: 'none' as const,
    borderColor: border,
    color: 'text.primary',
    bgcolor: isDark ? 'rgba(255,255,255,0.04)' : 'transparent',
    '&:hover': {
      bgcolor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.04)',
      borderColor: border,
    },
    '&:active': {
      borderColor: 'primary.main',
      color: 'primary.main',
      bgcolor: isDark ? 'rgba(59,130,246,0.14)' : 'rgba(59,130,246,0.08)',
    },
    '&.Mui-disabled': { opacity: 0.45 },
  }
}

export function ExportBatchPanel({
  title,
  statusText,
  counts,
  totalCount,
  batchTotal,
  vendorDisplayName,
  exportEnabled,
  exportScope,
}: ExportBatchPanelProps) {
  const { mode } = useAppTheme()
  const { showToast } = useToast()
  const [filter, setFilter] = useState<ExportVerdictFilter>('all')
  const [exporting, setExporting] = useState(false)
  const isDark = mode === 'dark'

  const defaultFormat = readDefaultExportFormat()
  const filteredCount = counts[filter] ?? totalCount

  const runExport = useCallback(
    async (format: 'csv' | 'xlsx') => {
      if (!exportEnabled) {
        showToast(
          exportScope === 'full'
            ? 'Full export unlocks when the batch finishes'
            : 'No finished QC rows to export yet',
          'warning',
        )
        return
      }
      if (filteredCount === 0) {
        showToast('No rows match the current verdict filter', 'warning')
        return
      }

      setExporting(true)
      try {
        const result = await exportQcBatch({
          scope: exportScope,
          format,
          filter,
          results: isElectronDesktop() ? undefined : getBrowserFallbackResults(),
          batchTotal,
          vendorDisplayName,
        })
        if (!result.ok) {
          const cancelled = result.error.toLowerCase().includes('cancel')
          showToast(result.error, cancelled ? 'info' : 'error')
          return
        }
        const scopeLabel = exportScope === 'partial' ? 'Partial' : 'Full'
        const formatLabel = format === 'csv' ? 'CSV' : 'Excel'
        const destination = result.filePath ?? result.fileName
        showToast(
          `${scopeLabel} export · ${result.rowCount} row(s) · ${formatLabel} · ${destination}`,
          'success',
        )
      } finally {
        setExporting(false)
      }
    },
    [
      batchTotal,
      exportEnabled,
      exportScope,
      filteredCount,
      filter,
      showToast,
      vendorDisplayName,
    ],
  )

  const border = isDark ? '#2a2a2a' : 'rgba(15,23,42,0.12)'

  return (
    <Box
      sx={{
        height: '100%',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        p: { xs: 1.75, sm: 2 },
        borderRadius: 0.5,
        border: '1px solid',
        borderColor: border,
        bgcolor: isDark ? '#141416' : '#ffffff',
      }}
    >
      <Box>
        <Typography
          sx={{
            fontSize: '11px',
            fontWeight: 700,
            letterSpacing: '0.06em',
            color: 'text.secondary',
            textTransform: 'uppercase',
          }}
        >
          {title}
        </Typography>
        <Typography
          sx={{
            fontSize: '12px',
            color: 'text.secondary',
            mt: 0.5,
            lineHeight: 1.45,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {statusText}
        </Typography>
      </Box>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          {PRIMARY_FILTERS.map((option) => {
            const selected = filter === option.key
            return (
              <Button
                key={option.key}
                variant="outlined"
                color="inherit"
                onClick={() => setFilter(option.key)}
                sx={filterButtonSx(selected, isDark, border)}
              >
                {option.label} ({counts[option.key]})
              </Button>
            )
          })}
        </Box>
        <Box>
          <Button
            variant="outlined"
            color="inherit"
            onClick={() => setFilter('exceptions')}
            sx={filterButtonSx(filter === 'exceptions', isDark, border)}
          >
            Exceptions ({counts.exceptions})
          </Button>
        </Box>
      </Box>

      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mt: 'auto', pt: 0.25 }}>
        {exporting && <CircularProgress size={18} thickness={5} />}
        <Button
          variant="outlined"
          color="inherit"
          disabled={!exportEnabled || exporting}
          onClick={() => void runExport('csv')}
          sx={exportActionBtnSx(isDark, border)}
        >
          {defaultFormat === 'csv' ? 'CSV - default' : 'CSV'}
        </Button>
        <Button
          variant="outlined"
          color="inherit"
          disabled={!exportEnabled || exporting}
          onClick={() => void runExport('xlsx')}
          sx={exportActionBtnSx(isDark, border)}
        >
          {defaultFormat === 'xlsx' ? 'Excel - default' : 'Excel'}
        </Button>
      </Box>
    </Box>
  )
}
