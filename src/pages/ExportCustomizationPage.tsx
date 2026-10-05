import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  IconButton,
  Paper,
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
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import { PageFrame } from '../components/layout/PageFrame'
import { useToast } from '../components/toast'
import { useBatchDemo } from '../context/BatchDemoContext'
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
import {
  countExportVerdicts,
  filterQcResultsForExport,
  type ExportVerdictFilter,
} from '../utils/qcExport'
import {
  buildExportRowValues,
  buildMandatoryExportColumns,
  discoverExportCatalog,
  type ExportColumnDef,
} from '../utils/qcExportColumns'

const PREVIEW_LIMIT = 10

const FILTER_OPTIONS: { key: ExportVerdictFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pass', label: 'Pass' },
  { key: 'fail', label: 'Fail' },
  { key: 'manual', label: 'Manual' },
  { key: 'exceptions', label: 'Exceptions' },
]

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

export function ExportCustomizationPage() {
  const { completed, status, startedAt } = useBatchDemo()
  const { showToast } = useToast()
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

  const renderOptionalRow = (key: string, index: number) => {
    const col = optionalByKey.get(key)
    if (!col) return null
    return (
      <Box
        key={key}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          py: 0.25,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Checkbox
          size="small"
          disabled={controlsDisabled}
          checked={Boolean(effectiveDraft.optionalEnabled[key])}
          onChange={(_, checked) =>
            setDraft((prev) => ({
              ...prev,
              optionalEnabled: { ...prev.optionalEnabled, [key]: checked },
            }))
          }
        />
        <Typography sx={{ fontSize: '12px', flex: 1, minWidth: 0 }} noWrap title={col.label}>
          {col.label}
        </Typography>
        <IconButton
          size="small"
          aria-label="Move up"
          disabled={controlsDisabled || index === 0}
          onClick={() => moveOptionalColumn(index, -1)}
        >
          <ArrowUpwardIcon sx={{ fontSize: 16 }} />
        </IconButton>
        <IconButton
          size="small"
          aria-label="Move down"
          disabled={controlsDisabled || index === effectiveDraft.optionalOrder.length - 1}
          onClick={() => moveOptionalColumn(index, 1)}
        >
          <ArrowDownwardIcon sx={{ fontSize: 16 }} />
        </IconButton>
      </Box>
    )
  }

  const renderMandatoryRow = (col: ExportColumnDef) => (
    <Box
      key={col.key}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        py: 0.25,
        borderBottom: '1px solid',
        borderColor: 'divider',
        opacity: 0.95,
      }}
    >
      <Checkbox size="small" checked disabled />
      <Typography sx={{ fontSize: '12px', flex: 1, minWidth: 0 }} title={col.label}>
        {col.label}
      </Typography>
      <Typography sx={{ fontSize: '10px', color: 'text.secondary', fontWeight: 600 }}>REQUIRED</Typography>
    </Box>
  )

  return (
    <PageFrame
      title="Export Customization"
      subtitle="Configure Excel export before QC · locked while batch runs"
      actions={
        <Button
          variant="contained"
          color="primary"
          disabled={exporting || completed.length === 0}
          startIcon={exporting ? <CircularProgress size={16} color="inherit" /> : <FileDownloadOutlinedIcon />}
          onClick={() => void handleExport()}
          sx={{ textTransform: 'none', fontWeight: 600 }}
        >
          Export to Excel (.xlsx)
        </Button>
      }
    >
      {isLocked && (
        <Alert
          severity="info"
          icon={<LockOutlinedIcon fontSize="inherit" />}
          sx={{ borderRadius: 0.5, '& .MuiAlert-message': { fontSize: '13px' } }}
        >
          {LOCK_MESSAGE}
        </Alert>
      )}

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: 'minmax(280px, 360px) 1fr' },
          gap: 2,
          alignItems: 'start',
          pointerEvents: controlsDisabled ? 'none' : 'auto',
          opacity: controlsDisabled ? 0.72 : 1,
        }}
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary', mb: 1 }}>
              VERDICT FILTER
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
              {FILTER_OPTIONS.map((option) => {
                const selected = effectiveDraft.verdictFilter === option.key
                return (
                  <Button
                    key={option.key}
                    size="small"
                    variant={selected ? 'contained' : 'outlined'}
                    color="inherit"
                    disabled={controlsDisabled}
                    onClick={() => updateDraft({ verdictFilter: option.key })}
                    sx={{ textTransform: 'none', fontSize: '11px', minHeight: 28 }}
                  >
                    {option.label} ({verdictCounts[option.key]})
                  </Button>
                )
              })}
            </Box>
          </Paper>

          <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
            <FormControlLabel
              sx={{
                alignItems: 'center',
                m: 0,
                gap: 1,
                '& .MuiSwitch-root': { mr: 1 },
              }}
              control={
                <Switch
                  checked={effectiveDraft.includeSummarySheet}
                  onChange={(_, checked) => updateDraft({ includeSummarySheet: checked })}
                  size="small"
                  disabled={controlsDisabled}
                />
              }
              label={<Typography sx={{ fontSize: '13px' }}>Include Summary sheet</Typography>}
            />
            {effectiveDraft.includeSummarySheet && (
              <Box sx={{ mt: 1, pl: 0.5 }}>
                <Typography sx={{ fontSize: '12px', color: 'text.secondary' }}>
                  Total SKUs {summary.total} · Pass {summary.passPct} · Fail {summary.failPct} ·{' '}
                  {summary.timeTakenLabel}
                </Typography>
              </Box>
            )}
          </Paper>

          <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary', mb: 1 }}>
              MANDATORY COLUMNS
            </Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
              {mandatoryColumns.map(renderMandatoryRow)}
            </Box>
          </Paper>

          <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary', mb: 1 }}>
              OPTIONAL COLUMNS
            </Typography>
            <Typography sx={{ fontSize: '11px', color: 'text.secondary', mb: 1 }}>
              From QC result structure · default all selected
            </Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
              {effectiveDraft.optionalOrder.map((key, index) => renderOptionalRow(key, index))}
            </Box>
          </Paper>

          <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary', mb: 1 }}>
              TEMPLATES
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, mb: 1.5 }}>
              <TextField
                size="small"
                placeholder="Template name"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                disabled={controlsDisabled}
                fullWidth
                sx={{ '& input': { fontSize: '13px' } }}
              />
              <Button
                variant="outlined"
                size="small"
                disabled={controlsDisabled}
                onClick={handleSaveTemplate}
                sx={{ textTransform: 'none', flexShrink: 0 }}
              >
                Save
              </Button>
            </Box>
            {templates.length === 0 ? (
              <Typography sx={{ fontSize: '12px', color: 'text.secondary' }}>No saved templates yet.</Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                {templates.map((tpl) => (
                  <Box
                    key={tpl.id}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                    }}
                  >
                    <Button
                      size="small"
                      disabled={controlsDisabled}
                      onClick={() => loadTemplate(tpl.config)}
                      sx={{ textTransform: 'none', fontSize: '12px', justifyContent: 'flex-start' }}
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
                      sx={{ textTransform: 'none', fontSize: '11px', color: 'text.secondary', minWidth: 0 }}
                    >
                      Delete
                    </Button>
                  </Box>
                ))}
              </Box>
            )}
          </Paper>
        </Box>

        <Box sx={{ pointerEvents: 'auto' }}>
          <Typography sx={{ fontSize: '13px', fontWeight: 700, mb: 1 }}>
            Preview
            <Typography component="span" sx={{ fontSize: '12px', fontWeight: 400, color: 'text.secondary', ml: 1 }}>
              First {PREVIEW_LIMIT} of {filteredRows.length} filtered rows · {activeColumnKeys.length} columns
              {isLocked ? ' · locked config' : ''}
            </Typography>
          </Typography>
          <Paper sx={{ borderRadius: 0.5, border: '1px solid', borderColor: 'divider', overflow: 'auto' }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  {previewHeaders.map((label) => (
                    <TableCell key={label} sx={{ fontSize: '11px', fontWeight: 700, whiteSpace: 'nowrap' }}>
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
                      sx={{ fontSize: '12px', color: 'text.secondary', py: 3 }}
                    >
                      {completed.length === 0
                        ? 'Configure columns before QC. Preview fills as results complete.'
                        : 'No rows match the current filter.'}
                    </TableCell>
                  </TableRow>
                )}
                {previewRows.map((row) => {
                  const values = buildExportRowValues(row, activeColumnKeys)
                  return (
                    <TableRow key={row.id}>
                      {values.map((value, i) => (
                        <TableCell
                          key={`${row.id}-${activeColumnKeys[i]}`}
                          sx={{ fontSize: '12px', maxWidth: 220, whiteSpace: 'nowrap' }}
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
          </Paper>
          <Typography sx={{ fontSize: '11px', color: 'text.secondary', mt: 1 }}>
            Excel export: bold headers, frozen top row, auto-fit widths, Pass/Fail highlighting on VERDICT.
          </Typography>
        </Box>
      </Box>
    </PageFrame>
  )
}
