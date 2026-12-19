import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Box,
  Chip,
  Typography,
  Table,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
  IconButton,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import type { QcComparisonField, QcResult } from '../../types/qc'
import { fontFamilyMono } from '../../theme/typography'
import { formatUsd, tokenCostUsd } from '../../utils/aiPricing'
import { resolveQcImageUrls } from '../../utils/qcImages'
import { RawScrapeComparePair } from '../sandbox/RawScrapeComparePair'
import { QcVerdictChip } from '../status'
import { QcProductImage } from './QcProductImage'
import { QcResearchSummary } from './QcResearchSummary'
import { researchErrorMessage } from '../../utils/qcResearchSummary'

type ComparisonDialogProps = {
  open: boolean
  result: QcResult | null
  loading?: boolean
  onClose: () => void
}

const COMPARE_FIELD_ORDER = ['title', 'brand', 'model', 'pack', 'upc', 'image'] as const

const CELL_SX = {
  px: 1,
  py: 0.65,
  borderColor: 'divider',
} as const

function looksLikeUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim())
}

function identityValue(result: QcResult, key: string): string | undefined {
  return result.identity.find((f) => f.key === key)?.value
}

function fieldOutcomeLabel(outcome: QcComparisonField['outcome']): string {
  if (outcome === 'MATCH') return 'MATCH'
  if (outcome === 'REVIEW') return 'NEEDS REVIEW'
  return 'NO MATCH'
}

function manualReviewReason(result: QcResult): string {
  const scrapeError = researchErrorMessage(result)
  if (scrapeError) return scrapeError

  const reviewFields = result.comparisons.filter(
    (field) => field.key !== 'error' && field.outcome === 'REVIEW',
  )
  if (reviewFields.length > 0) {
    return reviewFields
      .map((field) => {
        const detail = field.reason?.trim()
        return detail ? `${field.label}: ${detail}` : `${field.label} needs review`
      })
      .join(' · ')
  }

  const mismatchFields = result.comparisons.filter((field) => field.outcome === 'MISMATCH')
  if (mismatchFields.length > 0) {
    return mismatchFields.map((field) => `${field.label} mismatch`).join(' · ')
  }

  return 'One or more fields require manual review before this SKU can pass QC.'
}

function FieldResult({ field }: { field: QcComparisonField }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.35, minWidth: 0, maxWidth: '100%' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
        <Chip
          size="small"
          label={fieldOutcomeLabel(field.outcome)}
          color={
            field.outcome === 'MATCH' ? 'success' : field.outcome === 'REVIEW' ? 'warning' : 'error'
          }
          sx={{ height: 20, fontSize: '10px', fontWeight: 700, borderRadius: 0.5 }}
        />
        {typeof field.score === 'number' ? (
          <Typography sx={{ fontSize: '10px', fontWeight: 700, fontFamily: fontFamilyMono }}>
            Score {field.score}%
          </Typography>
        ) : null}
      </Box>
      {field.reason ? (
        <Typography
          title={field.reason}
          sx={{
            fontSize: '10px',
            color: 'text.secondary',
            lineHeight: 1.35,
            display: '-webkit-box',
            WebkitLineClamp: 3,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {field.reason}
        </Typography>
      ) : null}
    </Box>
  )
}

export function ComparisonDialog({ open, result, loading = false, onClose }: ComparisonDialogProps) {
  if (!open) return null
  if (loading && !result) {
    return (
      <Dialog
        open={open}
        onClose={onClose}
        maxWidth="sm"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 0.5 } } }}
      >
        <DialogContent sx={{ py: 5, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5 }}>
          <CircularProgress size={20} />
          <Typography sx={{ fontSize: '12.5px', color: 'text.secondary' }}>
            Loading SKU details…
          </Typography>
        </DialogContent>
      </Dialog>
    )
  }
  if (!result) return null

  const sourceLabel = result.sourceColumnLabel ?? 'Vendor'
  const targetLabel = result.targetColumnLabel ?? 'Amazon'
  const titleParts = result.identity.map((f) => f.value).filter(Boolean)
  const { sourceUrl, targetUrl } = resolveQcImageUrls(result)
  const hasTokens = result.inputTokens != null || result.outputTokens != null
  const cost =
    result.inputTokens != null && result.outputTokens != null
      ? tokenCostUsd(result.inputTokens, result.outputTokens, result.usageCalls)
      : null

  const sku = identityValue(result, 'sku')
  const asin = identityValue(result, 'listing_id')
  const hasRawScrapes = result.sourceRawExtract != null || result.targetRawExtract != null
  const isResearchMissRow = result.comparisons.some((field) => field.key === 'error')
  const showManualReviewReason = result.verdict === 'MANUAL_REVIEW'

  const rows = COMPARE_FIELD_ORDER.flatMap((key) => {
    const field = result.comparisons.find((item) => item.key === key)
    if (field) return [field]
    if (key === 'image' && (sourceUrl || targetUrl)) {
      return [
        {
          key: 'image',
          label: 'Image',
          sourceValue: sourceUrl ?? '',
          targetValue: targetUrl ?? '',
          outcome: !sourceUrl || !targetUrl ? ('MISMATCH' as const) : undefined,
        },
      ]
    }
    return []
  })

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      slotProps={{ paper: { sx: { borderRadius: 0.5, maxHeight: '90vh' } } }}
    >
      <DialogTitle
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          fontSize: '14px',
          fontWeight: 700,
          py: 1,
          px: 2,
          gap: 1,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
            <QcVerdictChip verdict={result.verdict} />
            <Typography
              sx={{
                fontSize: '14px',
                fontWeight: 700,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {titleParts.join(' · ') || result.id}
            </Typography>
          </Box>
          <Box sx={{ mt: 0.4, display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap' }}>
            {result.identity.map((f) => (
              <Typography
                key={f.key}
                sx={{ fontSize: '10px', color: 'text.secondary', fontFamily: fontFamilyMono }}
              >
                {f.label}: {f.value}
              </Typography>
            ))}
            <Typography sx={{ fontSize: '10px', color: 'text.secondary' }}>
              {rows.length} field{rows.length === 1 ? '' : 's'} · {sourceLabel} vs {targetLabel}
            </Typography>
            {hasTokens ? (
              <>
                <Typography sx={{ fontSize: '10px', color: 'text.secondary', fontFamily: fontFamilyMono }}>
                  In {(result.inputTokens ?? 0).toLocaleString()}
                </Typography>
                <Typography sx={{ fontSize: '10px', color: 'text.secondary', fontFamily: fontFamilyMono }}>
                  Out {(result.outputTokens ?? 0).toLocaleString()}
                </Typography>
                <Typography sx={{ fontSize: '10px', color: 'text.secondary', fontFamily: fontFamilyMono }}>
                  {cost != null ? formatUsd(cost) : '—'}
                </Typography>
              </>
            ) : null}
          </Box>
        </Box>
        <IconButton size="small" onClick={onClose} aria-label="Close" sx={{ mt: -0.25 }}>
          <CloseIcon sx={{ fontSize: 18 }} />
        </IconButton>
      </DialogTitle>

      <DialogContent
        sx={{
          px: 2,
          pt: 1.25,
          pb: 1.5,
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
          overflow: 'auto',
        }}
      >
        {showManualReviewReason ? (
          <Box
            sx={{
              border: '1px solid',
              borderColor: 'warning.main',
              borderRadius: 0.5,
              px: 1.25,
              py: 0.85,
              bgcolor: (theme) =>
                theme.palette.mode === 'dark'
                  ? 'rgba(245, 158, 11, 0.08)'
                  : 'rgba(245, 158, 11, 0.06)',
            }}
          >
            <Typography
              sx={{
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.05em',
                color: 'warning.main',
              }}
            >
              MANUAL REVIEW
            </Typography>
            <Typography sx={{ fontSize: '12px', fontWeight: 600, mt: 0.35, lineHeight: 1.45 }}>
              {manualReviewReason(result)}
            </Typography>
          </Box>
        ) : null}

        {rows.length === 0 && !isResearchMissRow ? (
          <Typography sx={{ fontSize: '12px', color: 'text.secondary' }}>
            No comparison fields for this result.
          </Typography>
        ) : rows.length === 0 ? null : (
          <Box
            sx={{
              border: '1px solid',
              borderColor: 'divider',
              borderRadius: 0.5,
              overflow: 'hidden',
            }}
          >
            <Typography
              sx={{
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.05em',
                color: 'text.secondary',
                px: 1,
                py: 0.6,
                borderBottom: '1px solid',
                borderColor: 'divider',
                bgcolor: 'action.hover',
              }}
            >
              QC COMPARISONS
            </Typography>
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
                    {sourceLabel}
                  </TableCell>
                  <TableCell sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>
                    {targetLabel}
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
                {rows.map((field) => {
                  const isImage =
                    field.key === 'image' ||
                    looksLikeUrl(field.sourceValue) ||
                    looksLikeUrl(field.targetValue)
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
                        {isImage && looksLikeUrl(field.sourceValue) ? (
                          <QcProductImage
                            src={field.sourceValue}
                            alt={`${sourceLabel} image`}
                            showUrl={false}
                            size="sm"
                          />
                        ) : (
                          field.sourceValue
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
                        {isImage && looksLikeUrl(field.targetValue) ? (
                          <QcProductImage
                            src={field.targetValue}
                            alt={`${targetLabel} image`}
                            showUrl={false}
                            size="sm"
                          />
                        ) : (
                          field.targetValue
                        )}
                      </TableCell>
                      <TableCell sx={{ verticalAlign: alignTop ? 'top' : 'middle', width: { xs: 148, sm: 200, md: 228 } }}>
                        <FieldResult field={field} />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </Box>
        )}

        {isResearchMissRow ? <QcResearchSummary result={result} /> : null}

        {hasRawScrapes && (
          <Accordion
            disableGutters
            elevation={0}
            defaultExpanded={false}
            slotProps={{ transition: { unmountOnExit: true } }}
            sx={{
              border: '1px solid',
              borderColor: 'divider',
              borderRadius: 0.5,
              '&:before': { display: 'none' },
              overflow: 'hidden',
            }}
          >
            <AccordionSummary
              expandIcon={<ExpandMoreIcon sx={{ fontSize: 18 }} />}
              sx={{
                minHeight: 36,
                px: 1,
                '& .MuiAccordionSummary-content': { my: 0.5 },
              }}
            >
              <Typography sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.05em', color: 'text.secondary' }}>
                RAW SCRAPE DATA
              </Typography>
            </AccordionSummary>
            <AccordionDetails sx={{ px: 1, pt: 0, pb: 1 }}>
              <RawScrapeComparePair
                amazonData={result.targetRawExtract}
                vendorData={result.sourceRawExtract}
                asin={asin}
                sku={sku}
                maxHeight={{ xs: 160, lg: 180 }}
                hideWhenEmpty={false}
                amazonEmptyMessage="No Amazon data was found for this SKU."
                vendorEmptyMessage="No vendor listing data was found for this SKU."
              />
            </AccordionDetails>
          </Accordion>
        )}
      </DialogContent>
    </Dialog>
  )
}
