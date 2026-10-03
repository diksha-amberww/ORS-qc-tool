import {
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ChangeEvent,
  type RefObject,
} from 'react'
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  FormGroup,
  Paper,
  Radio,
  RadioGroup,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import { PageFrame } from '../components/layout/PageFrame'
import { Pagination, getPageItemRange, DEFAULT_PAGE_SIZE_OPTIONS } from '../components/pagination'
import { useToast } from '../components/toast'
import {
  AVAILABLE_INPUT_FIELDS,
  fieldsFromIds,
  loadSavedFieldIds,
  saveFieldIds,
  type InputFieldDef,
} from '../data/inputFields'
import {
  buildPastePlaceholder,
  buildSamplePaste,
  parseDelimitedText,
  validateRows,
  type InputRow,
} from '../utils/inputParse'
import { fontFamilyMono } from '../theme/typography'

/**
 * Fixed character width per column. Shared by the header table and the paste
 * textarea tab-stops so Excel TSV columns line up under the headings.
 */
const COLUMN_WIDTH_CH = 16
const PREVIEW_ROWS_PER_PAGE = 25
/** How many error lines to mount in the DOM (full list may be larger but capped in parse). */
const ERROR_DISPLAY_LIMIT = 40

const uploadToolbarBtnSx = {
  height: 32,
  fontSize: '12px',
  borderRadius: 0.5,
} as const

const pasteInputSx = {
  width: '100%',
  bgcolor: 'background.paper',
  '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
  '& .MuiInputBase-root': {
    width: '100%',
    fontFamily: fontFamilyMono,
    fontSize: '12px',
    fontWeight: 600,
    borderRadius: 0,
    alignItems: 'flex-start',
    bgcolor: 'background.paper',
    color: 'text.primary',
    tabSize: COLUMN_WIDTH_CH,
    MozTabSize: COLUMN_WIDTH_CH,
    '&.Mui-disabled': {
      bgcolor: 'background.paper',
    },
  },
  '& .MuiInputBase-input': {
    width: '100% !important',
    boxSizing: 'border-box',
    px: 1.5,
    py: 1.25,
    whiteSpace: 'pre',
    overflowX: 'auto',
    bgcolor: 'background.paper',
    color: 'text.primary',
    WebkitTextFillColor: 'inherit',
    tabSize: COLUMN_WIDTH_CH,
    MozTabSize: COLUMN_WIDTH_CH,
    '&.Mui-disabled': {
      bgcolor: 'background.paper',
      WebkitTextFillColor: 'inherit',
      opacity: 1,
    },
  },
} as const

const TabularColumnHeader = memo(function TabularColumnHeader({
  fields,
}: {
  fields: InputFieldDef[]
}) {
  if (fields.length === 0) return null
  const tableWidthCh = fields.length * COLUMN_WIDTH_CH
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Box
        component="table"
        sx={{
          width: `${tableWidthCh}ch`,
          tableLayout: 'fixed',
          borderCollapse: 'collapse',
          fontFamily: fontFamilyMono,
          fontSize: '11px',
          '& th': {
            width: `${COLUMN_WIDTH_CH}ch`,
            maxWidth: `${COLUMN_WIDTH_CH}ch`,
            fontFamily: fontFamilyMono,
            fontSize: '11px',
            fontWeight: 500,
            letterSpacing: '0.04em',
            lineHeight: 1.5,
            textAlign: 'left',
            verticalAlign: 'middle',
            // Muted label — clearly distinct from the brighter paste values below
            color: 'text.secondary',
            px: 0,
            py: 1.1,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          },
        }}
      >
        <Box component="colgroup">
          {fields.map((field) => (
            <Box component="col" key={field.id} sx={{ width: `${COLUMN_WIDTH_CH}ch` }} />
          ))}
        </Box>
        <Box component="thead">
          <Box component="tr">
            {fields.map((field) => (
              <Box component="th" key={field.id} scope="col" title={field.label}>
                {field.label}
              </Box>
            ))}
          </Box>
        </Box>
      </Box>
    </Box>
  )
})

/**
 * Uncontrolled multiline input so large Excel pastes stay in the DOM and do not
 * rewrite React state (or re-render the page) on every keystroke / paste.
 *
 * The textarea always holds the complete pasted text. Pagination / preview never
 * write back into this control. `resetKey` remounts only when fields are Saved
 * (intentional sample reset) — never on validate or page changes.
 */
const PasteDataInput = memo(function PasteDataInput({
  fields,
  disabled,
  resetKey,
  defaultValue,
  inputRef,
  onUserEdit,
}: {
  fields: InputFieldDef[]
  disabled: boolean
  resetKey: number
  defaultValue: string
  inputRef: RefObject<HTMLTextAreaElement | null>
  onUserEdit: () => void
}) {
  const placeholder = useMemo(
    () => (fields.length > 0 ? buildPastePlaceholder(fields) : 'Save input fields first'),
    [fields],
  )

  return (
    <TextField
      key={resetKey}
      multiline
      minRows={8}
      fullWidth
      defaultValue={defaultValue}
      inputRef={inputRef}
      onInput={onUserEdit}
      placeholder={placeholder}
      disabled={disabled}
      sx={pasteInputSx}
    />
  )
})

const ValidationErrors = memo(function ValidationErrors({ errors }: { errors: string[] }) {
  const visible = errors.slice(0, ERROR_DISPLAY_LIMIT)
  const hiddenCount = errors.length - visible.length
  return (
    <Alert severity="error" sx={{ borderRadius: 0.5, '& .MuiAlert-message': { fontSize: '12px' } }}>
      {visible.map((e, i) => (
        <Box key={`${i}-${e.slice(0, 48)}`}>{e}</Box>
      ))}
      {hiddenCount > 0 && (
        <Box sx={{ mt: 0.5, fontWeight: 600 }}>… and {hiddenCount} more issue(s)</Box>
      )}
    </Alert>
  )
})

/**
 * Display-only window over the full validated `rows` array. Pagination never
 * mutates or replaces the underlying dataset (or the original paste text).
 */
const ValidatedPreview = memo(function ValidatedPreview({
  rows,
  fields,
}: {
  rows: InputRow[]
  fields: InputFieldDef[]
}) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PREVIEW_ROWS_PER_PAGE)

  const { start, end } = getPageItemRange(page, pageSize, rows.length)
  // Slice is for rendering only — `rows` remains the complete validated set.
  const visibleRows = rows.slice(start, end)

  return (
    <Box>
      <Alert
        severity="success"
        sx={{ borderRadius: 0.5, mb: 1.5, '& .MuiAlert-message': { fontSize: '12px' } }}
      >
        {rows.length} rows validated successfully. Start QC is available.
      </Alert>
      <Typography sx={{ fontSize: '13px', fontWeight: 700, mb: 1 }}>Preview</Typography>
      <Paper sx={{ borderRadius: 0.5, border: '1px solid', borderColor: 'divider', overflow: 'auto' }}>
        <Table size="small" sx={{ tableLayout: 'fixed' }}>
          <TableHead>
            <TableRow>
              {fields.map((f) => (
                <TableCell
                  key={f.id}
                  sx={{ fontSize: '11px', fontWeight: 700, width: `${COLUMN_WIDTH_CH}ch` }}
                >
                  {f.label}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {visibleRows.map((row, idx) => (
              <TableRow key={start + idx}>
                {fields.map((f) => (
                  <TableCell key={f.id} sx={{ fontSize: '12px', fontFamily: fontFamilyMono }}>
                    {row[f.id]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Pagination
          totalItems={rows.length}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          pageSizeOptions={DEFAULT_PAGE_SIZE_OPTIONS}
          onPageSizeChange={(next) => {
            setPageSize(next)
            setPage(1)
          }}
          boundaryCount={3}
        />
      </Paper>
    </Box>
  )
})

type UploadPageProps = {
  onStartQc?: () => void
}

export function UploadPage({ onStartQc }: UploadPageProps) {
  const [draftIds, setDraftIds] = useState<string[]>(() => loadSavedFieldIds())
  const [savedIds, setSavedIds] = useState<string[]>(() => loadSavedFieldIds())
  const savedFields = useMemo(() => fieldsFromIds(savedIds), [savedIds])

  const [mode, setMode] = useState<'paste' | 'file'>('paste')
  const initialPaste = useMemo(
    () => buildSamplePaste(fieldsFromIds(loadSavedFieldIds())),
    [],
  )
  /** Seed for intentional remounts (Save fields only). Never used as live paste state. */
  const [pasteDefault, setPasteDefault] = useState(initialPaste)
  const [pasteResetKey, setPasteResetKey] = useState(0)
  const pasteInputRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  /**
   * Complete pasted / typed input, preserved exactly. Survives mode switches,
   * validation, pagination, and re-renders. Only overwritten when the user edits
   * the textarea or clicks Save (sample reset).
   */
  const pasteTextRef = useRef(initialPaste)
  /** File contents kept off the hot paste path; updated only when a file is chosen. */
  const fileTextRef = useRef('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  /** Full validated row set — preview pagination does not shrink this. */
  const [validRows, setValidRows] = useState<InputRow[] | null>(null)
  const [previewEpoch, setPreviewEpoch] = useState(0)
  const [isValidating, setIsValidating] = useState(false)
  const [isPending, startTransition] = useTransition()
  const validateGenRef = useRef(0)
  const { showToast } = useToast()

  const draftDirty = useMemo(
    () => draftIds.join('\0') !== savedIds.join('\0'),
    [draftIds, savedIds],
  )

  const clearValidationIfNeeded = useCallback(() => {
    setValidRows((prev) => (prev !== null ? null : prev))
    setErrors((prev) => (prev.length > 0 ? [] : prev))
  }, [])

  /** Keep the full paste string in a ref without putting it in React render state. */
  const syncPasteTextFromInput = useCallback(() => {
    const el = pasteInputRef.current
    if (el) pasteTextRef.current = el.value
    clearValidationIfNeeded()
  }, [clearValidationIfNeeded])

  const clearFileInput = useCallback(() => {
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [])

  const applySampleUploadData = useCallback(
    (fields: InputFieldDef[]) => {
      validateGenRef.current += 1
      setIsValidating(false)
      const sample = buildSamplePaste(fields)
      pasteTextRef.current = sample
      setPasteDefault(sample)
      setPasteResetKey((k) => k + 1)
      setValidRows(null)
      setErrors([])
      setFileName(null)
      fileTextRef.current = ''
      clearFileInput()
    },
    [clearFileInput],
  )

  const toggleDraft = useCallback((id: string) => {
    setDraftIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      return [...prev, id]
    })
  }, [])

  const handleReset = () => {
    if (isValidating || isPending) return
    validateGenRef.current += 1
    setIsValidating(false)
    setDraftIds([])
    setSavedIds([])
    setMode('paste')
    pasteTextRef.current = ''
    setPasteDefault('')
    setPasteResetKey((k) => k + 1)
    setValidRows(null)
    setErrors([])
    setPreviewEpoch(0)
    setFileName(null)
    fileTextRef.current = ''
    clearFileInput()
    showToast('Upload section reset', 'info')
  }

  const handleSaveFields = () => {
    if (draftIds.length === 0) {
      showToast('Select at least one field', 'warning')
      return
    }
    const ordered = draftIds.filter((id) => Boolean(AVAILABLE_INPUT_FIELDS.find((f) => f.id === id)))
    saveFieldIds(ordered)
    setSavedIds(ordered)
    setDraftIds(ordered)
    const nextFields = fieldsFromIds(ordered)
    applySampleUploadData(nextFields)
    showToast('Input fields saved', 'success')
  }

  const runHeavyValidation = useCallback(
    (raw: string, fields: InputFieldDef[], gen: number) => {
      const { rows, errors: parseErrors } = parseDelimitedText(raw, fields)
      const validationErrors = [...parseErrors, ...validateRows(rows, fields)]

      // Drop stale results if the user clicked Validate again or edited meanwhile.
      if (gen !== validateGenRef.current) return

      startTransition(() => {
        setErrors(validationErrors)
        if (validationErrors.length === 0) {
          // Store every parsed row; preview only windows this array for display.
          setValidRows(rows)
          setPreviewEpoch((n) => n + 1)
          showToast(`${rows.length} rows validated successfully`, 'success')
        } else {
          setValidRows(null)
        }
        setIsValidating(false)
      })
    },
    [startTransition, showToast],
  )

  const handleValidate = () => {
    if (savedFields.length === 0) {
      setErrors(['Save at least one input field before validating'])
      setValidRows(null)
      return
    }

    // Prefer live textarea value when mounted; fall back to preserved ref (e.g. file mode).
    if (pasteInputRef.current) {
      pasteTextRef.current = pasteInputRef.current.value
    }
    const raw = mode === 'paste' ? pasteTextRef.current : fileTextRef.current

    if (mode === 'file' && !fileName) {
      setErrors(['Choose a .csv or .xlsx file first'])
      setValidRows(null)
      return
    }
    if (mode === 'file' && fileName?.endsWith('.xlsx') && !fileTextRef.current) {
      setErrors([
        'Excel (.xlsx) binary preview is not parsed in this template. Paste tab-separated rows from Excel, or upload a .csv file with the selected columns.',
      ])
      setValidRows(null)
      return
    }
    if (!raw.trim()) {
      setErrors(['Paste or upload product data before validating'])
      setValidRows(null)
      return
    }

    const gen = ++validateGenRef.current
    setIsValidating(true)
    setErrors([])
    setValidRows(null)

    // Yield so the Validate click paints before CPU-heavy parse/validate work.
    // Does not modify pasteTextRef / the textarea.
    window.setTimeout(() => {
      if (gen !== validateGenRef.current) return
      runHeavyValidation(raw, savedFields, gen)
    }, 0)
  }

  const handleStartQc = () => {
    if (!validRows || validRows.length === 0) return
    onStartQc?.()
  }

  const onFileChange = (file: File | null) => {
    if (!file) return
    setFileName(file.name)
    clearValidationIfNeeded()
    if (file.name.endsWith('.csv') || file.name.endsWith('.txt')) {
      file.text().then((text) => {
        fileTextRef.current = text
      })
    } else {
      fileTextRef.current = ''
    }
  }

  const handleModeChange = (_: ChangeEvent<HTMLInputElement>, value: string) => {
    // Flush textarea → ref before any visibility change so the full paste is kept.
    if (pasteInputRef.current) {
      pasteTextRef.current = pasteInputRef.current.value
    }
    setMode(value as 'paste' | 'file')
    clearValidationIfNeeded()
  }

  const busy = isValidating || isPending

  return (
    <PageFrame
      title="Upload"
      subtitle="Configure required columns for this QC tool, then paste or upload product data."
      actions={
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button variant="outlined" onClick={handleReset} disabled={busy} sx={uploadToolbarBtnSx}>
            Reset
          </Button>
          {busy && <CircularProgress size={16} thickness={5} />}
          <Button variant="outlined" onClick={handleValidate} disabled={busy} sx={uploadToolbarBtnSx}>
            Validate
          </Button>
          <Button
            variant="contained"
            disabled={!validRows || validRows.length === 0 || busy}
            onClick={handleStartQc}
            sx={{ ...uploadToolbarBtnSx, boxShadow: 'none' }}
          >
            Start QC
          </Button>
        </Box>
      }
    >
      <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
        <Typography sx={{ fontSize: '13px', fontWeight: 700, mb: 0.5 }}>Input fields</Typography>
        <Typography sx={{ fontSize: '12px', color: 'text.secondary', mb: 1.5 }}>
          Check the columns required for this vendor QC tool, then click Save.
        </Typography>
        <FormGroup row sx={{ gap: 0.5, mb: 1.5 }}>
          {AVAILABLE_INPUT_FIELDS.map((field) => (
            <FormControlLabel
              key={field.id}
              control={
                <Checkbox
                  size="small"
                  checked={draftIds.includes(field.id)}
                  onChange={() => toggleDraft(field.id)}
                />
              }
              label={<Typography sx={{ fontSize: '12px' }}>{field.label}</Typography>}
            />
          ))}
        </FormGroup>
        <Button
          variant="contained"
          onClick={handleSaveFields}
          disabled={draftIds.length === 0 || !draftDirty}
          sx={{ height: 32, fontSize: '12px', borderRadius: 0.5, boxShadow: 'none' }}
        >
          Save
        </Button>
      </Paper>

      <RadioGroup row value={mode} onChange={handleModeChange}>
        <FormControlLabel
          value="paste"
          control={<Radio size="small" />}
          label={<Typography sx={{ fontSize: '12px' }}>Text paste</Typography>}
        />
        <FormControlLabel
          value="file"
          control={<Radio size="small" />}
          label={<Typography sx={{ fontSize: '12px' }}>File upload</Typography>}
        />
      </RadioGroup>

      {/* Keep paste input mounted across mode switches so the full dataset is never discarded. */}
      <Paper
        sx={{
          display: mode === 'paste' ? 'block' : 'none',
          borderRadius: 0.5,
          border: '1px solid',
          borderColor: 'divider',
          overflow: 'hidden',
          bgcolor: 'background.paper',
          opacity: savedFields.length === 0 ? 0.6 : 1,
        }}
        aria-hidden={mode !== 'paste'}
      >
        <Box
          sx={{
            px: 1.5,
            borderBottom: '1px solid',
            borderColor: 'divider',
            bgcolor: 'background.paper',
          }}
        >
          {savedFields.length === 0 ? (
            <Typography sx={{ fontSize: '12px', color: 'text.secondary', py: 1.1 }}>
              Save input fields to show the column header here
            </Typography>
          ) : (
            <TabularColumnHeader fields={savedFields} />
          )}
        </Box>
        <PasteDataInput
          fields={savedFields}
          disabled={savedFields.length === 0}
          resetKey={pasteResetKey}
          defaultValue={pasteDefault}
          inputRef={pasteInputRef}
          onUserEdit={syncPasteTextFromInput}
        />
      </Paper>

      <Paper
        sx={{
          display: mode === 'file' ? 'block' : 'none',
          p: 2,
          borderRadius: 0.5,
          border: '1px dashed',
          borderColor: 'divider',
        }}
        aria-hidden={mode !== 'file'}
      >
        {savedFields.length > 0 && (
          <Box sx={{ mb: 1.5 }}>
            <TabularColumnHeader fields={savedFields} />
          </Box>
        )}
        <Button
          component="label"
          variant="outlined"
          disabled={savedFields.length === 0}
          startIcon={<UploadFileOutlinedIcon sx={{ fontSize: 16 }} />}
          sx={{ height: 32, fontSize: '12px', borderRadius: 0.5 }}
        >
          Choose file
          <input
            ref={fileInputRef}
            type="file"
            hidden
            accept=".csv,.xlsx,.txt"
            onChange={(e) => onFileChange(e.target.files?.[0] ?? null)}
          />
        </Button>
        {fileName && (
          <Typography sx={{ fontSize: '12px', mt: 1, color: 'text.secondary' }}>{fileName}</Typography>
        )}
        <Typography sx={{ fontSize: '11px', mt: 1, color: 'text.secondary' }}>
          File columns must match the selected fields above
        </Typography>
      </Paper>

      {errors.length > 0 && <ValidationErrors errors={errors} />}

      {validRows && (
        <ValidatedPreview key={previewEpoch} rows={validRows} fields={savedFields} />
      )}
    </PageFrame>
  )
}
