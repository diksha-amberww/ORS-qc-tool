import { Box, Chip, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import type { QcResult } from '../../types/qc'
import { fontFamilyMono } from '../../theme/typography'
import { researchFieldsFromResult, summarizeResearchSides } from '../../utils/qcResearchSummary'
import { QcProductImage } from './QcProductImage'

const CELL_SX = {
  px: 1,
  py: 0.65,
  borderColor: 'divider',
} as const

const SECTION_LABEL_SX = {
  fontSize: '10px',
  fontWeight: 700,
  letterSpacing: '0.05em',
  color: 'text.secondary',
  px: 1,
  py: 0.6,
  borderBottom: '1px solid',
  borderColor: 'divider',
  bgcolor: 'action.hover',
} as const

function looksLikeUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim())
}

function ExtractionResult({ extracted }: { extracted: boolean }) {
  return (
    <Chip
      size="small"
      label={extracted ? 'Extracted' : 'Not extracted'}
      color={extracted ? 'success' : 'warning'}
      sx={{ height: 20, fontSize: '10px', fontWeight: 700, borderRadius: 0.5 }}
    />
  )
}

/** Research-miss rows only — same bordered section + table styling as QC comparisons. */
export function QcResearchSummary({ result }: { result: QcResult }) {
  const { vendor, amazon, headline } = summarizeResearchSides(result)
  const fields = researchFieldsFromResult(result)

  return (
    <Box
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 0.5,
        overflow: 'hidden',
      }}
    >
      <Typography sx={SECTION_LABEL_SX}>EXTRACTED RESEARCH</Typography>
      <Box sx={{ px: 1, py: 0.85, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Typography sx={{ fontSize: '12px', fontWeight: 600, lineHeight: 1.4 }}>{headline}</Typography>
        <Typography sx={{ fontSize: '11px', color: 'text.secondary', mt: 0.35 }}>{vendor.summary}</Typography>
        <Typography sx={{ fontSize: '11px', color: 'text.secondary' }}>{amazon.summary}</Typography>
      </Box>
      <Table
        size="small"
        sx={{
          tableLayout: 'fixed',
          width: '100%',
          '& .MuiTableCell-root': CELL_SX,
        }}
      >
        <TableHead>
          <TableRow>
            <TableCell sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary', width: 88 }}>
              Field
            </TableCell>
            <TableCell sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>
              Vendor
            </TableCell>
            <TableCell sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>
              Amazon
            </TableCell>
            <TableCell
              sx={{
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.04em',
                color: 'text.secondary',
                width: { xs: 148, sm: 200, md: 228 },
              }}
            >
              Result
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {fields.map((field) => {
            const isImage = field.key === 'image'
            const alignTop = field.key === 'title' || isImage
            return (
              <TableRow key={field.key}>
                <TableCell
                  sx={{
                    fontSize: '11px',
                    fontWeight: 700,
                    width: 88,
                    verticalAlign: alignTop ? 'top' : 'middle',
                  }}
                >
                  {field.label}
                </TableCell>
                <TableCell
                  sx={{
                    fontSize: '12px',
                    fontFamily: fontFamilyMono,
                    verticalAlign: alignTop ? 'top' : 'middle',
                    wordBreak: 'break-word',
                  }}
                >
                  {field.vendorExtracted ? (
                    isImage && looksLikeUrl(field.vendorValue) ? (
                      <QcProductImage src={field.vendorValue} alt="Vendor image" showUrl={false} size="sm" />
                    ) : (
                      field.vendorValue
                    )
                  ) : (
                    '—'
                  )}
                </TableCell>
                <TableCell
                  sx={{
                    fontSize: '12px',
                    fontFamily: fontFamilyMono,
                    verticalAlign: alignTop ? 'top' : 'middle',
                    wordBreak: 'break-word',
                  }}
                >
                  {field.amazonExtracted ? (
                    isImage && looksLikeUrl(field.amazonValue) ? (
                      <QcProductImage src={field.amazonValue} alt="Amazon image" showUrl={false} size="sm" />
                    ) : (
                      field.amazonValue
                    )
                  ) : (
                    '—'
                  )}
                </TableCell>
                <TableCell sx={{ verticalAlign: alignTop ? 'top' : 'middle', width: { xs: 148, sm: 200, md: 228 } }}>
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.35 }}>
                    <ExtractionResult extracted={field.vendorExtracted} />
                    <ExtractionResult extracted={field.amazonExtracted} />
                  </Box>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </Box>
  )
}