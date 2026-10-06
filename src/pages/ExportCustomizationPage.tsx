import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import BookmarkBorderOutlinedIcon from '@mui/icons-material/BookmarkBorderOutlined'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined'
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined'
import ViewColumnOutlinedIcon from '@mui/icons-material/ViewColumnOutlined'
import { PageFrame } from '../components/layout/PageFrame'
import { useToast } from '../components/toast'
import { useBatchDemo } from '../context/BatchDemoContext'
import { useAppTheme } from '../theme'
import { generateCustomExcel } from '../services/customExportApi'
import type { CustomExportConfig, CustomExportSummary } from '../types/customExport'
import {
  draftToColumnKeys,
  mergeDraftWithCatalog,
  readExportDraft,
  readLockedExportSnapshot,
  writeExportDraft,
  type CustomExportDraft,
} from '../utils/customExportDraft'
import {
  deleteCustomExportTemplate,
  listCustomExportTemplates,
  saveCustomExportTemplate,
} from '../utils/customExportStorage'
import { countExportVerdicts, filterQcResultsForExport } from '../utils/qcExport'
import {
  buildExportRowValues,
  buildMandatoryExportColumns,
  discoverExportCatalog,
  type ExportColumnDef,
} from '../utils/qcExportColumns'
import { VerdictFilterChipGroup } from '../components/export/VerdictFilterChipGroup'

const PREVIEW_LIMIT = 10

const LOCK_MESSAGE =
  'Export settings locked — QC batch is running. Settings will unlock after batch completes or stops.'

function formatTimeTaken(startedAt: number | null, status: string, now: number): string {
  if (!startedAt) return '—'
  if (status === 'running' || status === 'paused') {
    const sec = Math.max((now - startedAt) / 1000, 0)
    return `${sec.toFixed(1)}s (in progress)`
  }
  const sec = Math.max((now - startedAt) / 1000, 0)
  if (sec < 60) return `${sec.toFixed(1)}s`
  const min = Math.floor(sec / 60)
  const rem = Math.round(sec % 60)
  return `${min}m ${rem}s`
}

function buildSummary(
  rows: ReturnType<typeof filterQcResultsForExport>,
  startedAt: number | null,
  status: string,
  now: number,
): CustomExportSummary {
  let pass = 0
  let fail = 0
  let manual = 0
  for (const r of rows) {
    if (r.verdict === 'PASS') pass++
    else if (r.verdict === 'FAIL') fail++
    else manual++
  }
  const total = rows.length
  const passPct = total > 0 ? `${((pass / total) * 100).toFixed(1)}%` : '0%'
  const failPct = total > 0 ? `${((fail / total) * 100).toFixed(1)}%` : '0%'
  return {
    total,
    pass,
    fail,
    manual,
    passPct,
    failPct,
    timeTakenLabel: formatTimeTaken(startedAt, status, now),
  }
}

function isBatchExportLocked(status: string): boolean {
  return status === 'running' || status === 'paused'
}

type SettingsSectionProps = {
  title: string
  description?: string
  icon?: ReactNode
  children: ReactNode
  isDark: boolean
}

function SettingsSection({ title, description, icon, children, isDark }: SettingsSectionProps) {
  return (
    <Box
      sx={{
        borderRadius: 2,
        border: '1px solid',
        borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
        bgcolor: isDark ? 'rgba(255,255,255,0.02)' : 'rgba(255,255,255,0.9)',
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          px: 2,
          py: 1.5,
          borderBottom: '1px solid',
          borderColor: 'divider',
          display: 'flex',
          alignItems: 'flex-start',
          gap: 1.25,
        }}
      >
        {icon && (
          <Box
            sx={{
              mt: 0.15,
              width: 28,
              height: 28,
              borderRadius: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              bgcolor: isDark ? 'rgba(59,130,246,0.12)' : 'rgba(59,130,246,0.08)',
              color: 'primary.main',
              flexShrink: 0,
            }}
          >
            {icon}
          </Box>
        )}
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: '13px', fontWeight: 650, letterSpacing: '-0.01em', lineHeight: 1.3 }}>
            {title}
          </Typography>
          {description && (
            <Typography sx={{ fontSize: '11px', color: 'text.secondary', mt: 0.35, lineHeight: 1.45 }}>
              {description}
            </Typography>
          )}
        </Box>
      </Box>
      <Box sx={{ p: 2.25 }}>{children}</Box>
    </Box>
  )
}

export function ExportCustomizationPage() {
  const { completed, status, startedAt } = useBatchDemo()
  const { showToast } = useToast()
  const { mode } = useAppTheme()
  const isDark = mode === 'dark'
  const [now, setNow] = useState(() => Date.now())
  const [draft, setDraft] = useState<CustomExportDraft>(() => readExportDraft())
  const [templateName, setTemplateName] = useState('')
  const [templates, setTemplates] = useState(() => listCustomExportTemplates())
  const [exporting, setExporting] = useState(false)

  const isLocked = isBatchExportLocked(status)

  const { mandatory, optional } = useMemo(
    () => discoverExportCatalog(completed),
    [completed],
  )
  const optionalByKey = useMemo(() => new Map(optional.map((c) => [c.key, c])), [optional])
  const mandatoryColumns = useMemo(() => buildMandatoryExportColumns(), [])

  const panelBg = isDark ? '#121214' : '#f8fafc'
  const previewShellBg = isDark
    ? 'linear-gradient(180deg, rgba(22,22,24,0.98) 0%, rgba(12,12,13,0.98) 100%)'
    : 'linear-gradient(180deg, #ffffff 0%, #f1f5f9 100%)'

  useEffect(() => {
    if (isLocked) {
      const snapshot = readLockedExportSnapshot()
      if (snapshot) {
        setDraft(mergeDraftWithCatalog(snapshot, completed))
      }
      return
    }
    setDraft((prev) => mergeDraftWithCatalog(prev, completed))
  }, [completed, isLocked])

  useEffect(() => {
    if (isLocked) return
    writeExportDraft(draft)
  }, [draft, isLocked])

  useEffect(() => {
    if (status !== 'running' && status !== 'paused') {
      setNow(Date.now())
      return
    }
    const id = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [status])

  const effectiveDraft = useMemo(() => {
    if (isLocked) {
      const snapshot = readLockedExportSnapshot()
      if (snapshot) return mergeDraftWithCatalog(snapshot, completed)
    }
    return draft
  }, [completed, draft, isLocked])

  const activeColumnKeys = useMemo(
    () => draftToColumnKeys(effectiveDraft, completed),
    [effectiveDraft, completed],
  )

  const previewHeaders = useMemo(() => {
    const catalog = new Map([...mandatory, ...optional].map((c) => [c.key, c]))
    return activeColumnKeys.map((key) => catalog.get(key)?.label ?? key)
  }, [activeColumnKeys, mandatory, optional])

  const verdictCounts = useMemo(() => countExportVerdicts(completed), [completed])

  const filteredRows = useMemo(
    () => filterQcResultsForExport(completed, effectiveDraft.verdictFilter),
    [completed, effectiveDraft.verdictFilter],
  )

  const previewRows = useMemo(
    () => filteredRows.slice(0, PREVIEW_LIMIT),
    [filteredRows],
  )

  const summary = useMemo(
    () => buildSummary(filteredRows, startedAt, status, now),
    [filteredRows, startedAt, status, now],
  )

  const optionalEnabledCount = useMemo(
    () => effectiveDraft.optionalOrder.filter((k) => effectiveDraft.optionalEnabled[k]).length,
    [effectiveDraft.optionalEnabled, effectiveDraft.optionalOrder],
  )

  const updateDraft = useCallback(
    (patch: Partial<CustomExportDraft>) => {
      if (isLocked) return
      setDraft((prev) => ({ ...prev, ...patch }))
    },
    [isLocked],
  )

  const moveOptionalColumn = useCallback(
    (index: number, direction: -1 | 1) => {
      if (isLocked) return
      setDraft((prev) => {
        const next = [...prev.optionalOrder]
        const target = index + direction
        if (target < 0 || target >= next.length) return prev
        const tmp = next[index]
        next[index] = next[target]
        next[target] = tmp
        return { ...prev, optionalOrder: next }
      })
    },
    [isLocked],
  )

  const loadTemplate = useCallback(
    (config: CustomExportConfig) => {
      if (isLocked) {
        showToast('Cannot load templates while export settings are locked', 'warning')
        return
      }
      setDraft(mergeDraftWithCatalog(config, completed))
      showToast('Template loaded', 'success')
    },
    [completed, isLocked, showToast],
  )

  const handleSaveTemplate = useCallback(() => {
    if (isLocked) return
    try {
      const saved = saveCustomExportTemplate(templateName, draft)
      setTemplates(listCustomExportTemplates())
      setTemplateName(saved.name)
      showToast(`Saved template "${saved.name}"`, 'success')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save template'
      showToast(message, 'error')
    }
  }, [draft, isLocked, showToast, templateName])

  const handleExport = useCallback(async () => {
    const exportDraft = isLocked
      ? mergeDraftWithCatalog(readLockedExportSnapshot() ?? effectiveDraft, completed)
      : draft
    const columnKeys = draftToColumnKeys(exportDraft, completed)

    if (completed.length === 0) {
      showToast('No QC results to export yet', 'warning')
      return
    }
    if (filteredRows.length === 0) {
      showToast('No rows match the current verdict filter', 'warning')
      return
    }

    const exportSummary = buildSummary(
      filterQcResultsForExport(completed, exportDraft.verdictFilter),
      startedAt,
      status,
      now,
    )

    setExporting(true)
    try {
      const result = await generateCustomExcel({
        results: completed,
        filter: exportDraft.verdictFilter,
        columnKeys,
        includeSummarySheet: exportDraft.includeSummarySheet,
        summary: exportSummary,
      })
      if (!result.ok) {
        showToast(result.error, 'error')
        return
      }
      showToast(`Exported ${result.rowCount} row(s) · ${result.fileName}`, 'success')
    } finally {
      setExporting(false)
    }
  }, [
    completed,
    draft,
    effectiveDraft,
    filteredRows.length,
    isLocked,
    now,
    showToast,
    startedAt,
    status,
  ])

  const controlsDisabled = isLocked

  const columnRowSx = {
    display: 'flex',
    alignItems: 'center',
    gap: 0.75,
    px: 1,
    py: 0.65,
    borderRadius: 1.5,
    transition: 'background-color 120ms ease',
    '&:hover': {
      bgcolor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)',
    },
  } as const

  const renderOptionalRow = (key: string, index: number) => {
    const col = optionalByKey.get(key)
    if (!col) return null
    const checked = Boolean(effectiveDraft.optionalEnabled[key])
    return (
      <Box key={key} sx={columnRowSx}>
        <Checkbox
          size="small"
          disabled={controlsDisabled}
          checked={checked}
          onChange={(_, nextChecked) =>
            setDraft((prev) => ({
              ...prev,
              optionalEnabled: { ...prev.optionalEnabled, [key]: nextChecked },
            }))
          }
          sx={{ p: 0.25 }}
        />
        <Typography
          sx={{
            fontSize: '12px',
            flex: 1,
            minWidth: 0,
            fontWeight: checked ? 500 : 400,
            color: checked ? 'text.primary' : 'text.secondary',
          }}
          noWrap
          title={col.label}
        >
          {col.label}
        </Typography>
        <Stack direction="row" spacing={0.25} sx={{ flexShrink: 0 }}>
          <IconButton
            size="small"
            aria-label="Move up"
            disabled={controlsDisabled || index === 0}
            onClick={() => moveOptionalColumn(index, -1)}
            sx={{ width: 28, height: 28 }}
          >
            <ArrowUpwardIcon sx={{ fontSize: 15 }} />
          </IconButton>
          <IconButton
            size="small"
            aria-label="Move down"
            disabled={controlsDisabled || index === effectiveDraft.optionalOrder.length - 1}
            onClick={() => moveOptionalColumn(index, 1)}
            sx={{ width: 28, height: 28 }}
          >
            <ArrowDownwardIcon sx={{ fontSize: 15 }} />
          </IconButton>
        </Stack>
      </Box>
    )
  }

  const renderMandatoryRow = (col: ExportColumnDef) => (
    <Box key={col.key} sx={{ ...columnRowSx, opacity: 0.92, '&:hover': { bgcolor: 'transparent' } }}>
      <Checkbox size="small" checked disabled sx={{ p: 0.25 }} />
      <Typography sx={{ fontSize: '12px', flex: 1, minWidth: 0, fontWeight: 500 }} title={col.label}>
        {col.label}
      </Typography>
      <Chip
        label="Required"
        size="small"
        sx={{
          height: 22,
          fontSize: '10px',
          fontWeight: 600,
          letterSpacing: '0.02em',
          bgcolor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)',
          color: 'text.secondary',
          border: '1px solid',
          borderColor: 'divider',
        }}
      />
    </Box>
  )

  return (
    <PageFrame
      title="Export Customization"
      subtitle="Shape your Excel export before QC runs — settings lock when a batch starts"
      actions={
        <Button
          variant="contained"
          color="primary"
          disabled={exporting || completed.length === 0}
          startIcon={exporting ? <CircularProgress size={16} color="inherit" /> : <FileDownloadOutlinedIcon />}
          onClick={() => void handleExport()}
          sx={{
            textTransform: 'none',
            fontWeight: 600,
            px: 2,
            py: 0.85,
            borderRadius: 2,
            boxShadow: isDark ? '0 8px 24px rgba(59,130,246,0.25)' : '0 8px 20px rgba(59,130,246,0.2)',
          }}
        >
          Export to Excel (.xlsx)
        </Button>
      }
    >
      {isLocked && (
        <Alert
          severity="info"
          icon={<LockOutlinedIcon fontSize="small" />}
          sx={{
            borderRadius: 2,
            border: '1px solid',
            borderColor: isDark ? 'rgba(59,130,246,0.35)' : 'rgba(59,130,246,0.25)',
            bgcolor: isDark ? 'rgba(59,130,246,0.08)' : 'rgba(59,130,246,0.06)',
            '& .MuiAlert-message': { fontSize: '13px', lineHeight: 1.5 },
          }}
        >
          {LOCK_MESSAGE}
        </Alert>
      )}

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', xl: '400px minmax(0, 1fr)' },
          gap: 2.5,
          alignItems: 'stretch',
          minHeight: { md: 520 },
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 1.75,
            maxHeight: { xl: 'calc(100vh - 200px)' },
            overflowY: { xl: 'auto' },
            pr: { xl: 0.5 },
            pointerEvents: controlsDisabled ? 'none' : 'auto',
            opacity: controlsDisabled ? 0.65 : 1,
            transition: 'opacity 160ms ease',
          }}
        >
          <SettingsSection
            isDark={isDark}
            title="Verdict filter"
            description="Only rows matching the selected verdict are exported"
            icon={<TuneOutlinedIcon sx={{ fontSize: 16 }} />}
          >
            <VerdictFilterChipGroup
              value={effectiveDraft.verdictFilter}
              onChange={(verdictFilter) => updateDraft({ verdictFilter })}
              counts={verdictCounts}
              disabled={controlsDisabled}
              isDark={isDark}
            />
          </SettingsSection>

          <SettingsSection
            isDark={isDark}
            title="Summary sheet"
            description="Optional second worksheet with batch-level stats"
            icon={<TableChartOutlinedIcon sx={{ fontSize: 16 }} />}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 2,
                flexWrap: 'wrap',
              }}
            >
              <FormControlLabel
                sx={{
                  alignItems: 'center',
                  m: 0,
                  gap: 1.25,
                  '& .MuiSwitch-root': { mr: 0.5 },
                }}
                control={
                  <Switch
                    checked={effectiveDraft.includeSummarySheet}
                    onChange={(_, checked) => updateDraft({ includeSummarySheet: checked })}
                    disabled={controlsDisabled}
                  />
                }
                label={
                  <Typography sx={{ fontSize: '13px', fontWeight: 500 }}>Include summary sheet</Typography>
                }
              />
              {effectiveDraft.includeSummarySheet && (
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                  <Chip size="small" label={`${summary.total} SKUs`} variant="outlined" />
                  <Chip size="small" label={`Pass ${summary.passPct}`} color="success" variant="outlined" />
                  <Chip size="small" label={`Fail ${summary.failPct}`} color="error" variant="outlined" />
                  <Chip size="small" label={summary.timeTakenLabel} variant="outlined" />
                </Stack>
              )}
            </Box>
          </SettingsSection>

          <SettingsSection
            isDark={isDark}
            title="Mandatory columns"
            description={`${mandatoryColumns.length} fields always included in every export`}
            icon={<ViewColumnOutlinedIcon sx={{ fontSize: 16 }} />}
          >
            <Box sx={{ maxHeight: 220, overflowY: 'auto', pr: 0.5, mr: -0.5 }}>
              {mandatoryColumns.map(renderMandatoryRow)}
            </Box>
          </SettingsSection>

          <SettingsSection
            isDark={isDark}
            title="Optional columns"
            description={`${optionalEnabledCount} of ${effectiveDraft.optionalOrder.length} selected · reorder as needed`}
            icon={<ViewColumnOutlinedIcon sx={{ fontSize: 16 }} />}
          >
            <Box sx={{ maxHeight: 240, overflowY: 'auto', pr: 0.5, mr: -0.5 }}>
              {effectiveDraft.optionalOrder.map((key, index) => renderOptionalRow(key, index))}
            </Box>
          </SettingsSection>

          <SettingsSection
            isDark={isDark}
            title="Templates"
            description="Save and reuse export layouts"
            icon={<BookmarkBorderOutlinedIcon sx={{ fontSize: 16 }} />}
          >
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 1.5 }}>
              <TextField
                size="small"
                placeholder="e.g. Quick report"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                disabled={controlsDisabled}
                fullWidth
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: 2,
                    fontSize: '13px',
                    bgcolor: isDark ? 'rgba(0,0,0,0.25)' : 'background.paper',
                  },
                }}
              />
              <Button
                variant="contained"
                color="inherit"
                disabled={controlsDisabled}
                onClick={handleSaveTemplate}
                sx={{
                  textTransform: 'none',
                  flexShrink: 0,
                  px: 2,
                  borderRadius: 2,
                  bgcolor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
                  border: '1px solid',
                  borderColor: 'divider',
                }}
              >
                Save template
              </Button>
            </Stack>
            {templates.length === 0 ? (
              <Typography sx={{ fontSize: '12px', color: 'text.secondary', py: 1 }}>
                No templates yet. Save your current layout to load it in one click later.
              </Typography>
            ) : (
              <Stack spacing={0.75}>
                {templates.map((tpl) => (
                  <Box
                    key={tpl.id}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                      px: 1.25,
                      py: 0.75,
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: 'divider',
                      bgcolor: isDark ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.6)',
                    }}
                  >
                    <Button
                      size="small"
                      disabled={controlsDisabled}
                      onClick={() => loadTemplate(tpl.config)}
                      sx={{
                        textTransform: 'none',
                        fontSize: '13px',
                        fontWeight: 500,
                        justifyContent: 'flex-start',
                        color: 'text.primary',
                        px: 0.5,
                      }}
                    >
                      {tpl.name}
                    </Button>
                    <Button
                      size="small"
                      color="inherit"
                      disabled={controlsDisabled}
                      onClick={() => {
                        deleteCustomExportTemplate(tpl.id)
                        setTemplates(listCustomExportTemplates())
                      }}
                      sx={{
                        textTransform: 'none',
                        fontSize: '11px',
                        color: 'text.secondary',
                        minWidth: 0,
                      }}
                    >
                      Remove
                    </Button>
                  </Box>
                ))}
              </Stack>
            )}
          </SettingsSection>
        </Box>

        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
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
                Live preview
              </Typography>
              <Typography sx={{ fontSize: '12px', color: 'text.secondary', mt: 0.35 }}>
                First {PREVIEW_LIMIT} rows · {filteredRows.length} match filter · {activeColumnKeys.length} columns
                {isLocked ? ' · locked configuration' : ''}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              <Chip size="small" label={`${mandatoryColumns.length} required`} />
              <Chip size="small" label={`${optionalEnabledCount} optional`} variant="outlined" />
            </Stack>
          </Box>

          <Box sx={{ flex: 1, minHeight: 280, overflow: 'auto', bgcolor: isDark ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.5)' }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  {previewHeaders.map((label) => (
                    <TableCell
                      key={label}
                      sx={{
                        fontSize: '10px',
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        textTransform: 'uppercase',
                        whiteSpace: 'nowrap',
                        color: 'text.secondary',
                        bgcolor: isDark ? '#1a1a1d' : '#f1f5f9',
                        borderBottom: '1px solid',
                        borderColor: 'divider',
                        py: 1.25,
                      }}
                    >
                      {label}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {previewRows.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={Math.max(previewHeaders.length, 1)}
                      sx={{ border: 0, py: 6, textAlign: 'center' }}
                    >
                      <Typography sx={{ fontSize: '13px', fontWeight: 500, color: 'text.primary', mb: 0.5 }}>
                        {completed.length === 0 ? 'Ready for configuration' : 'No rows match this filter'}
                      </Typography>
                      <Typography sx={{ fontSize: '12px', color: 'text.secondary', maxWidth: 360, mx: 'auto' }}>
                        {completed.length === 0
                          ? 'Set columns and filters before starting QC. Preview populates as results arrive.'
                          : 'Try a different verdict filter to see matching rows.'}
                      </Typography>
                    </TableCell>
                  </TableRow>
                )}
                {previewRows.map((row, rowIndex) => {
                  const values = buildExportRowValues(row, activeColumnKeys)
                  return (
                    <TableRow
                      key={row.id}
                      sx={{
                        bgcolor:
                          rowIndex % 2 === 0
                            ? 'transparent'
                            : isDark
                              ? 'rgba(255,255,255,0.02)'
                              : 'rgba(15,23,42,0.02)',
                      }}
                    >
                      {values.map((value, i) => (
                        <TableCell
                          key={`${row.id}-${activeColumnKeys[i]}`}
                          sx={{
                            fontSize: '12px',
                            maxWidth: 240,
                            whiteSpace: 'nowrap',
                            borderColor: 'divider',
                            py: 1.1,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                          title={value}
                        >
                          {value}
                        </TableCell>
                      ))}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </Box>

          <Divider />
          <Box sx={{ px: 2.5, py: 1.5, bgcolor: panelBg }}>
            <Typography sx={{ fontSize: '11px', color: 'text.secondary', lineHeight: 1.5 }}>
              Exported workbook: bold headers, frozen top row, auto-fit columns, and Pass/Fail highlighting on{' '}
              <Typography component="span" sx={{ fontSize: '11px', fontWeight: 600, color: 'text.primary' }}>
                VERDICT
              </Typography>
              .
            </Typography>
          </Box>
        </Box>
      </Box>
    </PageFrame>
  )
}
