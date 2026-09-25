import { useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Checkbox,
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

function TabularColumnHeader({ fields }: { fields: InputFieldDef[] }) {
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
          fontSize: '12px',
          '& th': {
            width: `${COLUMN_WIDTH_CH}ch`,
            maxWidth: `${COLUMN_WIDTH_CH}ch`,
            fontFamily: fontFamilyMono,
            fontSize: '12px',
            fontWeight: 700,
            lineHeight: 1.5,
            textAlign: 'left',
            verticalAlign: 'middle',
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
}

type UploadPageProps = {
  onStartQc?: () => void
}

export function UploadPage({ onStartQc }: UploadPageProps) {
  const [draftIds, setDraftIds] = useState<string[]>(() => loadSavedFieldIds())
  const [savedIds, setSavedIds] = useState<string[]>(() => loadSavedFieldIds())
  const savedFields = useMemo(() => fieldsFromIds(savedIds), [savedIds])

  const [mode, setMode] = useState<'paste' | 'file'>('paste')
  const [paste, setPaste] = useState(() => buildSamplePaste(fieldsFromIds(loadSavedFieldIds())))
  const [fileName, setFileName] = useState<string | null>(null)
  const [fileText, setFileText] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [validRows, setValidRows] = useState<InputRow[] | null>(null)
  const [toast, setToast] = useState('')

  const draftDirty = draftIds.join('\0') !== savedIds.join('\0')

  const toggleDraft = (id: string) => {
    setDraftIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      return [...prev, id]
    })
  }

  const handleSaveFields = () => {
    if (draftIds.length === 0) {
      setToast('Select at least one field')
      return
    }
    const ordered = draftIds.filter((id) => Boolean(AVAILABLE_INPUT_FIELDS.find((f) => f.id === id)))
    saveFieldIds(ordered)
    setSavedIds(ordered)
    setDraftIds(ordered)
    const nextFields = fieldsFromIds(ordered)
    setPaste(buildSamplePaste(nextFields))
    setValidRows(null)
    setErrors([])
    setFileName(null)
    setFileText('')
    setToast('Input fields saved')
  }

  const handleValidate = () => {
    if (savedFields.length === 0) {
      setErrors(['Save at least one input field before validating'])
      setValidRows(null)
      return
    }
    const raw = mode === 'paste' ? paste : fileText
    if (mode === 'file' && !fileName) {
      setErrors(['Choose a .csv or .xlsx file first'])
      setValidRows(null)
      return
    }
    if (mode === 'file' && fileName?.endsWith('.xlsx') && !fileText) {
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

    const { rows, errors: parseErrors } = parseDelimitedText(raw, savedFields)
    const validationErrors = [...parseErrors, ...validateRows(rows, savedFields)]
    setErrors(validationErrors)
    if (validationErrors.length === 0) {
      setValidRows(rows)
      setToast(`${rows.length} rows validated successfully`)
    } else {
      setValidRows(null)
    }
  }

  const handleStartQc = () => {
    if (!validRows || validRows.length === 0) return
    onStartQc?.()
  }

  const onFileChange = (file: File | null) => {
    if (!file) return
    setFileName(file.name)
    setValidRows(null)
    setErrors([])
    if (file.name.endsWith('.csv') || file.name.endsWith('.txt')) {
      file.text().then((text) => setFileText(text))
    } else {
      setFileText('')
    }
  }

  return (
    <PageFrame
      title="Upload"
      subtitle="Configure required columns for this QC tool, then paste or upload product data."
      toast={toast}
      onToastClose={() => setToast('')}
      actions={
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button
            variant="outlined"
            onClick={handleValidate}
            sx={{ height: 32, fontSize: '12px', borderRadius: 0.5 }}
          >
            Validate
          </Button>
          <Button
            variant="contained"
            disabled={!validRows || validRows.length === 0}
            onClick={handleStartQc}
            sx={{ height: 32, fontSize: '12px', borderRadius: 0.5, boxShadow: 'none' }}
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

      <RadioGroup row value={mode} onChange={(e) => setMode(e.target.value as 'paste' | 'file')}>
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

      {mode === 'paste' ? (
        <Paper
          sx={{
            borderRadius: 0.5,
            border: '1px solid',
            borderColor: 'divider',
            overflow: 'hidden',
            bgcolor: 'background.paper',
            opacity: savedFields.length === 0 ? 0.6 : 1,
          }}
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
          <TextField
            multiline
            minRows={8}
            fullWidth
            value={paste}
            onChange={(e) => {
              setPaste(e.target.value)
              setValidRows(null)
            }}
            placeholder={
              savedFields.length > 0
                ? buildPastePlaceholder(savedFields)
                : 'Save input fields first'
            }
            disabled={savedFields.length === 0}
            sx={{
              width: '100%',
              bgcolor: 'background.paper',
              '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
              '& .MuiInputBase-root': {
                width: '100%',
                fontFamily: fontFamilyMono,
                fontSize: '12px',
                borderRadius: 0,
                alignItems: 'flex-start',
                bgcolor: 'background.paper',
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
                WebkitTextFillColor: 'inherit',
                tabSize: COLUMN_WIDTH_CH,
                MozTabSize: COLUMN_WIDTH_CH,
                '&.Mui-disabled': {
                  bgcolor: 'background.paper',
                  WebkitTextFillColor: 'inherit',
                  opacity: 1,
                },
              },
            }}
          />
        </Paper>
      ) : (
        <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px dashed', borderColor: 'divider' }}>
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
      )}

      {errors.length > 0 && (
        <Alert severity="error" sx={{ borderRadius: 0.5, '& .MuiAlert-message': { fontSize: '12px' } }}>
          {errors.map((e) => (
            <Box key={e}>{e}</Box>
          ))}
        </Alert>
      )}

      {validRows && (
        <Box>
          <Alert severity="success" sx={{ borderRadius: 0.5, mb: 1.5, '& .MuiAlert-message': { fontSize: '12px' } }}>
            {validRows.length} rows validated successfully. Start QC is available.
          </Alert>
          <Typography sx={{ fontSize: '13px', fontWeight: 700, mb: 1 }}>Preview</Typography>
          <Paper sx={{ borderRadius: 0.5, border: '1px solid', borderColor: 'divider', overflow: 'auto' }}>
            <Table size="small" sx={{ tableLayout: 'fixed' }}>
              <TableHead>
                <TableRow>
                  {savedFields.map((f) => (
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
                {validRows.slice(0, 5).map((row, idx) => (
                  <TableRow key={idx}>
                    {savedFields.map((f) => (
                      <TableCell key={f.id} sx={{ fontSize: '12px', fontFamily: fontFamilyMono }}>
                        {row[f.id]}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>
        </Box>
      )}
    </PageFrame>
  )
}
