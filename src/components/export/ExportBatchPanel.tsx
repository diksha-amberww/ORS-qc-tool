import { useCallback, useMemo, useState } from 'react'
import { Box, Button, CircularProgress, Paper, Typography } from '@mui/material'
import { useAppTheme } from '../../theme'
import { useToast } from '../toast'
import { exportQcBatch } from '../../services/qcExportApi'
import type { QcResult } from '../../types/qc'
import {
  countExportVerdicts,
  filterQcResultsForExport,
  type ExportVerdictFilter,
} from '../../utils/qcExport'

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

const FILTER_OPTIONS: { key: ExportVerdictFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pass', label: 'Pass' },
  { key: 'fail', label: 'Fail' },
  { key: 'manual', label: 'Manual' },
  { key: 'exceptions', label: 'Exceptions' },
]

const formatBtnBaseSx = {
  flex: 1,
  minWidth: 0,
  height: 40,
  fontSize: '12px',
  fontWeight: 600,
  borderRadius: 0.5,
  boxShadow: 'none',
  textTransform: 'none',
} as const

type ExportBatchPanelProps = {
  title: string
  statusText: string
  rows: QcResult[]
  batchTotal: number
  vendorDisplayName?: string
  exportEnabled: boolean
  exportScope: ExportScope
}

export function ExportBatchPanel({
  title,
  statusText,
  rows,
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

  const counts = useMemo(() => countExportVerdicts(rows), [rows])

  const defaultFormat = readDefaultExportFormat()

  const filteredRows = useMemo(
    () => filterQcResultsForExport(rows, filter),
    [rows, filter],
  )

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
      if (filteredRows.length === 0) {
        showToast('No rows match the current verdict filter', 'warning')
        return
      }

      setExporting(true)
      try {
        const result = await exportQcBatch({
          scope: exportScope,
          format,
          filter,
          results: rows,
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
      filteredRows.length,
      filter,
      rows,
      showToast,
      vendorDisplayName,
    ],
  )

  const activeFilterSx = {
    borderColor: isDark ? 'rgba(255,255,255,0.22) !important' : 'rgba(24,24,27,0.18) !important',
    color: 'text.primary !important',
    bgcolor: isDark ? 'rgba(255,255,255,0.1) !important' : 'rgba(24,24,27,0.08) !important',
  } as const

  const filterBtnSx = {
    minHeight: 28,
    px: 1.1,
    py: 0.35,
    fontSize: '11px',
    fontWeight: 600,
    lineHeight: 1.2,
    borderRadius: 0.5,
    border: '1px solid',
    borderColor: 'divider',
    color: 'text.secondary',
    bgcolor: 'transparent',
    boxShadow: 'none',
    textTransform: 'none',
    '&:hover': {
      bgcolor: 'action.hover',
      borderColor: 'divider',
    },
  } as const

  return (
    <Paper
      sx={{
        p: { xs: 1.75, sm: 2 },
        borderRadius: 0.5,
        border: '1px solid',
        borderColor: 'divider',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        minWidth: 0,
      }}
    >
      <Box>
        <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>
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

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        {FILTER_OPTIONS.map((option) => {
          const selected = filter === option.key
          const count = counts[option.key]
          return (
            <Button
              key={option.key}
              variant="outlined"
              color="inherit"
              onClick={() => setFilter(option.key)}
              sx={[filterBtnSx, selected ? activeFilterSx : null]}
            >
              {option.label} ({count})
            </Button>
          )
        })}
      </Box>

      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mt: 'auto', pt: 0.25 }}>
        {exporting && <CircularProgress size={18} thickness={5} />}
        <Button
          variant="contained"
          color="inherit"
          disabled={!exportEnabled || exporting}
          onClick={() => void runExport('csv')}
          sx={{
            ...formatBtnBaseSx,
            bgcolor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(24,24,27,0.08)',
            color: 'text.primary',
            border: '1px solid',
            borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(24,24,27,0.12)',
            '&:hover': {
              bgcolor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(24,24,27,0.12)',
            },
            '&.Mui-disabled': {
              opacity: 0.45,
            },
          }}
        >
          {defaultFormat === 'csv' ? 'CSV - default' : 'CSV'}
        </Button>
        <Button
          variant="outlined"
          color="inherit"
          disabled={!exportEnabled || exporting}
          onClick={() => void runExport('xlsx')}
          sx={{
            ...formatBtnBaseSx,
            borderColor: 'divider',
            color: 'text.primary',
            '&.Mui-disabled': {
              opacity: 0.45,
            },
          }}
        >
          {defaultFormat === 'xlsx' ? 'Excel - default' : 'Excel'}
        </Button>
      </Box>
    </Paper>
  )
}
