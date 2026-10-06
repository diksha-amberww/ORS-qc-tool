import { useCallback, useMemo, useState } from 'react'
import { Box, Button, Chip, CircularProgress, Stack, Typography } from '@mui/material'
import GridOnOutlinedIcon from '@mui/icons-material/GridOnOutlined'
import TableViewOutlinedIcon from '@mui/icons-material/TableViewOutlined'
import { useAppTheme } from '../../theme'
import { useToast } from '../toast'
import { exportQcBatch } from '../../services/qcExportApi'
import type { QcResult } from '../../types/qc'
import {
  countExportVerdicts,
  filterQcResultsForExport,
  type ExportVerdictFilter,
} from '../../utils/qcExport'
import { VerdictFilterChipGroup } from './VerdictFilterChipGroup'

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

type ExportBatchPanelProps = {
  title: string
  statusText: string
  rows: QcResult[]
  batchTotal: number
  vendorDisplayName?: string
  exportEnabled: boolean
  exportScope: ExportScope
  description: string
}

export function ExportBatchPanel({
  title,
  statusText,
  rows,
  batchTotal,
  vendorDisplayName,
  exportEnabled,
  exportScope,
  description,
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

  const shellSx = {
    height: '100%',
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    borderRadius: 2,
    border: '1px solid',
    borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
    bgcolor: isDark ? 'rgba(255,255,255,0.02)' : 'rgba(255,255,255,0.9)',
    overflow: 'hidden',
  } as const

  return (
    <Box sx={shellSx}>
      <Box
        sx={{
          px: 2,
          py: 1.75,
          borderBottom: '1px solid',
          borderColor: 'divider',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 1.5,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: '14px', fontWeight: 650, letterSpacing: '-0.02em' }}>
            {title}
          </Typography>
          <Typography sx={{ fontSize: '11px', color: 'text.secondary', mt: 0.35, lineHeight: 1.45 }}>
            {description}
          </Typography>
        </Box>
        <Chip
          size="small"
          label={statusText}
          sx={{
            height: 24,
            fontSize: '11px',
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
            bgcolor: isDark ? 'rgba(0,0,0,0.25)' : 'rgba(15,23,42,0.05)',
            border: '1px solid',
            borderColor: 'divider',
          }}
        />
      </Box>

      <Box sx={{ p: 2.25, display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
        <Box>
          <Typography
            sx={{
              fontSize: '10px',
              fontWeight: 700,
              letterSpacing: '0.08em',
              color: 'text.secondary',
              mb: 1.25,
            }}
          >
            VERDICT FILTER
          </Typography>
          <VerdictFilterChipGroup
            value={filter}
            onChange={setFilter}
            counts={counts}
            isDark={isDark}
          />
          <Typography sx={{ fontSize: '11px', color: 'text.secondary', mt: 1.25, lineHeight: 1.45 }}>
            {filteredRows.length} row{filteredRows.length === 1 ? '' : 's'} match this filter
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.25} sx={{ mt: 'auto', pt: 0.75, alignItems: 'center' }}>
          {exporting && <CircularProgress size={18} thickness={5} />}
          <Button
            variant="contained"
            color="inherit"
            disabled={!exportEnabled || exporting}
            startIcon={<GridOnOutlinedIcon sx={{ fontSize: 18 }} />}
            onClick={() => void runExport('csv')}
            sx={{
              flex: 1,
              textTransform: 'none',
              fontWeight: 600,
              borderRadius: 2,
              py: 1,
              bgcolor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.06)',
              border: '1px solid',
              borderColor: 'divider',
              boxShadow: 'none',
              '&.Mui-disabled': { opacity: 0.45 },
            }}
          >
            {defaultFormat === 'csv' ? 'CSV · default' : 'CSV'}
          </Button>
          <Button
            variant="contained"
            color="primary"
            disabled={!exportEnabled || exporting}
            startIcon={<TableViewOutlinedIcon sx={{ fontSize: 18 }} />}
            onClick={() => void runExport('xlsx')}
            sx={{
              flex: 1,
              textTransform: 'none',
              fontWeight: 600,
              borderRadius: 2,
              py: 1,
              boxShadow: isDark ? '0 6px 20px rgba(59,130,246,0.22)' : '0 6px 16px rgba(59,130,246,0.18)',
              '&.Mui-disabled': { opacity: 0.45, boxShadow: 'none' },
            }}
          >
            {defaultFormat === 'xlsx' ? 'Excel · default' : 'Excel'}
          </Button>
        </Stack>
      </Box>
    </Box>
  )
}
