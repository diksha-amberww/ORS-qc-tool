import { useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Paper,
  Radio,
  RadioGroup,
  FormControlLabel,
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
import { parseDelimitedText, validateRows, type InputRow } from '../utils/inputParse'

const DEFAULT_PASTE = `REF001\tSKU-A1\tB08AB1CD2E
REF002\tSKU-B2\tB08AB1CD2F
REF003\tSKU-C3\tB08AB1CD30`

export function UploadPage() {
  const [mode, setMode] = useState<'paste' | 'file'>('paste')
  const [paste, setPaste] = useState(DEFAULT_PASTE)
  const [fileName, setFileName] = useState<string | null>(null)
  const [fileText, setFileText] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [validRows, setValidRows] = useState<InputRow[] | null>(null)
  const [toast, setToast] = useState('')

  const handleValidate = () => {
    const raw = mode === 'paste' ? paste : fileText
    if (mode === 'file' && !fileName) {
      setErrors(['Choose a .csv or .xlsx file first'])
      setValidRows(null)
      return
    }
    if (mode === 'file' && fileName?.endsWith('.xlsx') && !fileText) {
      setErrors(['Excel preview uses file name only in this template. Paste tab-separated rows or use a .csv file.'])
      setValidRows(null)
      return
    }
    const { rows, errors: parseErrors } = parseDelimitedText(raw)
    const validationErrors = [...parseErrors, ...validateRows(rows)]
    setErrors(validationErrors)
    if (validationErrors.length === 0) {
      setValidRows(rows)
      setToast(`${rows.length} rows loaded successfully`)
    } else {
      setValidRows(null)
    }
  }

  const onFileChange = (file: File | null) => {
    if (!file) return
    setFileName(file.name)
    if (file.name.endsWith('.csv') || file.name.endsWith('.txt')) {
      file.text().then((text) => setFileText(text))
    } else {
      setFileText('')
    }
  }

  return (
    <PageFrame
      title="Upload"
      subtitle="Reference ID, Vendor SKU, and Amazon ASIN — tab-separated paste or CSV file."
      toast={toast}
      onToastClose={() => setToast('')}
      actions={
        <Button variant="contained" onClick={handleValidate} sx={{ height: 32, fontSize: '12px', borderRadius: 0.5, boxShadow: 'none' }}>
          Validate
        </Button>
      }
    >
      <RadioGroup row value={mode} onChange={(e) => setMode(e.target.value as 'paste' | 'file')}>
        <FormControlLabel value="paste" control={<Radio size="small" />} label={<Typography sx={{ fontSize: '12px' }}>Text paste</Typography>} />
        <FormControlLabel value="file" control={<Radio size="small" />} label={<Typography sx={{ fontSize: '12px' }}>File upload</Typography>} />
      </RadioGroup>

      {mode === 'paste' ? (
        <TextField
          multiline
          minRows={8}
          fullWidth
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder="Reference_ID    Vendor_SKU    Amazon_ASIN"
          sx={{ '& .MuiInputBase-root': { fontFamily: 'monospace', fontSize: '12px', borderRadius: 0.5 } }}
        />
      ) : (
        <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px dashed', borderColor: 'divider' }}>
          <Button component="label" variant="outlined" startIcon={<UploadFileOutlinedIcon sx={{ fontSize: 16 }} />} sx={{ height: 32, fontSize: '12px', borderRadius: 0.5 }}>
            Choose file
            <input type="file" hidden accept=".csv,.xlsx,.txt" onChange={(e) => onFileChange(e.target.files?.[0] ?? null)} />
          </Button>
          {fileName && (
            <Typography sx={{ fontSize: '12px', mt: 1, color: 'text.secondary' }}>{fileName}</Typography>
          )}
        </Paper>
      )}

      {errors.length > 0 && (
        <Alert severity="error" sx={{ borderRadius: 0.5, '& .MuiAlert-message': { fontSize: '12px' } }}>
          {errors.map((e) => <Box key={e}>{e}</Box>)}
        </Alert>
      )}

      {validRows && (
        <Box>
          <Typography sx={{ fontSize: '13px', fontWeight: 700, mb: 1 }}>{validRows.length} rows loaded successfully</Typography>
          <Paper sx={{ borderRadius: 0.5, border: '1px solid', borderColor: 'divider', overflow: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {['Reference ID', 'Vendor SKU', 'Amazon ASIN'].map((h) => (
                    <TableCell key={h} sx={{ fontSize: '11px', fontWeight: 700 }}>{h}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {validRows.slice(0, 5).map((row) => (
                  <TableRow key={row.referenceId}>
                    <TableCell sx={{ fontSize: '12px' }}>{row.referenceId}</TableCell>
                    <TableCell sx={{ fontSize: '12px', fontFamily: 'monospace' }}>{row.vendorSku}</TableCell>
                    <TableCell sx={{ fontSize: '12px', fontFamily: 'monospace' }}>{row.amazonAsin}</TableCell>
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
