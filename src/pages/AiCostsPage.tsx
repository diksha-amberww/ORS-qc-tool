import { useCallback, useMemo, useState } from 'react'
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { PageFrame } from '../components/layout/PageFrame'
import { ConfirmDialog } from '../components/confirm'
import { useToast } from '../components/toast'
import { useAiUsage } from '../context/AiUsageContext'
import { useBatchDemo } from '../context/BatchDemoContext'
import { cleanActionButtonSx, useCleanButtonFlash } from '../hooks/useCleanButtonFlash'
import { clearQcUpload } from '../services/qcApi'
import { AI_COSTS_SUBTITLE, formatUsd, tokenCostUsd } from '../utils/aiPricing'
import { fontFamilyMono } from '../theme/typography'
import { useAppTheme } from '../theme'

function CostMetric({
  label,
  value,
  valueSize = '18px',
}: {
  label: string
  value: string
  valueSize?: string
}) {
  return (
    <Box
      sx={{
        p: 1.25,
        borderRadius: 0.5,
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(0,0,0,0.22)' : 'action.hover',
        minWidth: 0,
      }}
    >
      <Typography sx={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.06em', color: 'text.secondary' }}>
        {label.toUpperCase()}
      </Typography>
      <Typography
        sx={{
          fontSize: valueSize,
          fontWeight: 700,
          mt: 0.35,
          fontFamily: fontFamilyMono,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </Typography>
    </Box>
  )
}

export function AiCostsPage() {
  const { completed, total, running, reset } = useBatchDemo()
  const { allTimeInputTokens, allTimeOutputTokens, allTimeCostUsd, resetAllTimeUsage } = useAiUsage()
  const { showToast } = useToast()
  const { mode } = useAppTheme()
  const isDark = mode === 'dark'

  const [resetLifetimeOpen, setResetLifetimeOpen] = useState(false)
  const [resetMetricsOpen, setResetMetricsOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const metricsFlash = useCleanButtonFlash()
  const lifetimeFlash = useCleanButtonFlash()

  const metricsBtnSx = useMemo(
    () =>
      cleanActionButtonSx(metricsFlash.active, {
        height: 30,
        fontSize: '11px',
        borderRadius: 0.5,
        minWidth: 0,
        px: 1.25,
        flexShrink: 0,
      }),
    [metricsFlash.active],
  )

  const lifetimeBtnSx = useMemo(
    () =>
      cleanActionButtonSx(lifetimeFlash.active, {
        height: 30,
        fontSize: '11px',
        borderRadius: 0.5,
        minWidth: 0,
        px: 1.25,
        flexShrink: 0,
      }),
    [lifetimeFlash.active],
  )

  const { inputTokens, outputTokens, batchCost } = useMemo(() => {
    let input = 0
    let output = 0
    let batchCost = 0
    completed.forEach((r) => {
      input += r.inputTokens ?? 0
      output += r.outputTokens ?? 0
      batchCost += tokenCostUsd(r.inputTokens ?? 0, r.outputTokens ?? 0, r.usageCalls)
    })
    return { inputTokens: input, outputTokens: output, batchCost }
  }, [completed])

  const skuCount = completed.length
  const perSku = skuCount > 0 ? batchCost / skuCount : 0
  const per1000 = perSku * 1000
  const per10000 = perSku * 10000
  const progressTotal = total > 0 ? total : skuCount

  const callBreakdown = useMemo(
    () =>
      [...completed].reverse().map((result) => {
        const input = result.inputTokens ?? 0
        const output = result.outputTokens ?? 0
        const identity =
          result.identity
            .map((f) => f.value)
            .filter(Boolean)
            .join(' · ') || result.id
        return {
          id: result.id,
          identity,
          input,
          output,
          cost: tokenCostUsd(input, output, result.usageCalls),
        }
      }),
    [completed],
  )

  const handleResetMetrics = useCallback(async () => {
    if (busy) return
    metricsFlash.pulse()
    setBusy(true)
    try {
      await clearQcUpload()
      await reset()
      showToast('Live run metrics cleared — batch reset', 'info')
    } finally {
      setBusy(false)
      setResetMetricsOpen(false)
    }
  }, [busy, metricsFlash, reset, showToast])

  const handleResetLifetime = useCallback(() => {
    lifetimeFlash.pulse()
    resetAllTimeUsage()
    showToast('Lifetime AI costs cleared', 'info')
    setResetLifetimeOpen(false)
  }, [lifetimeFlash, resetAllTimeUsage, showToast])

  return (
    <PageFrame
      title="AI costs"
      subtitle={AI_COSTS_SUBTITLE}
      actions={
        <Typography
          sx={{
            fontSize: '11px',
            color: running ? 'primary.main' : 'text.secondary',
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {skuCount} / {progressTotal} SKUs in current run
        </Typography>
      }
    >
      <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 1.5,
            flexWrap: 'wrap',
            mb: 1.5,
          }}
        >
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.06em', color: 'text.secondary' }}>
              LIVE RUN DETAILS
            </Typography>
            <Typography sx={{ fontSize: '12px', color: 'text.secondary', mt: 0.35 }}>
              Current QC batch usage from completed SKUs. Totals update as each AI comparison finishes.
            </Typography>
          </Box>
          <Button
            variant="outlined"
            color="primary"
            size="small"
            disabled={busy || (skuCount === 0 && !running)}
            onClick={() => setResetMetricsOpen(true)}
            sx={metricsBtnSx}
          >
            Reset metrics
          </Button>
        </Box>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: '1fr',
              sm: 'repeat(2, 1fr)',
              lg: 'repeat(5, 1fr)',
            },
            gap: 1.25,
          }}
        >
          <CostMetric label="Input tokens" value={inputTokens.toLocaleString()} />
          <CostMetric label="Output tokens" value={outputTokens.toLocaleString()} />
          <CostMetric label="Cost incurred (USD)" value={formatUsd(batchCost)} valueSize="20px" />
          <CostMetric
            label="Est. ×1,000 SKUs (USD)"
            value={skuCount > 0 ? formatUsd(per1000) : '—'}
          />
          <CostMetric
            label="Est. ×10,000 SKUs (USD)"
            value={skuCount > 0 ? formatUsd(per10000) : '—'}
          />
        </Box>
      </Paper>

      <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 1.5,
            flexWrap: 'wrap',
            mb: 1.5,
          }}
        >
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.06em', color: 'text.secondary' }}>
              LIFETIME AI COSTS
            </Typography>
            <Typography sx={{ fontSize: '12px', color: 'text.secondary', mt: 0.35 }}>
              Cumulative AI tokens recorded by the QC engine (Live Output batch + Sandbox). Updates live as
              SKUs finish.
            </Typography>
          </Box>
          <Button
            variant="outlined"
            color="primary"
            size="small"
            onClick={() => setResetLifetimeOpen(true)}
            sx={lifetimeBtnSx}
          >
            Reset lifetime costs
          </Button>
        </Box>

        <Box sx={{ mb: 1.5 }}>
          <Typography sx={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.06em', color: 'text.secondary' }}>
            LIFETIME AI COSTS INCURRED (USD)
          </Typography>
          <Typography
            sx={{
              fontSize: '28px',
              fontWeight: 800,
              mt: 0.35,
              fontFamily: fontFamilyMono,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatUsd(allTimeCostUsd)}
          </Typography>
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' }, gap: 1.25 }}>
          <CostMetric label="Lifetime input tokens" value={allTimeInputTokens.toLocaleString()} valueSize="16px" />
          <CostMetric label="Lifetime output tokens" value={allTimeOutputTokens.toLocaleString()} valueSize="16px" />
        </Box>
      </Paper>

      <Accordion
        disableGutters
        elevation={0}
        sx={{
          borderRadius: '4px !important',
          border: '1px solid',
          borderColor: 'divider',
          bgcolor: isDark ? 'rgba(0,0,0,0.12)' : 'background.paper',
          '&:before': { display: 'none' },
          overflow: 'hidden',
        }}
      >
        <AccordionSummary
          expandIcon={<ExpandMoreIcon sx={{ fontSize: 20, color: 'text.secondary' }} />}
          sx={{
            minHeight: 44,
            px: 2,
            '& .MuiAccordionSummary-content': { my: 1 },
          }}
        >
          <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.06em', color: 'text.secondary' }}>
            SESSION & CALL BREAKDOWN
          </Typography>
        </AccordionSummary>
        <AccordionDetails sx={{ px: 0, pt: 0, pb: 0, borderTop: '1px solid', borderColor: 'divider' }}>
          {callBreakdown.length === 0 ? (
            <Typography sx={{ fontSize: '12px', color: 'text.secondary', px: 2, py: 2 }}>
              No finished SKUs in the current run yet. Breakdown fills as QC completes.
            </Typography>
          ) : (
            <Box sx={{ overflow: 'auto', maxHeight: 280 }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    {['SKU / Identity', 'Input', 'Output', 'Cost (USD)'].map((col) => (
                      <TableCell
                        key={col}
                        sx={{
                          fontSize: '10px',
                          fontWeight: 700,
                          letterSpacing: '0.06em',
                          textTransform: 'uppercase',
                          color: 'text.secondary',
                          bgcolor: isDark ? '#141416' : 'background.paper',
                          py: 1,
                          px: 1.5,
                        }}
                      >
                        {col}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {callBreakdown.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell sx={{ fontSize: '12px', py: 0.85, px: 1.5 }}>{row.identity}</TableCell>
                      <TableCell
                        sx={{
                          fontSize: '12px',
                          fontFamily: fontFamilyMono,
                          fontVariantNumeric: 'tabular-nums',
                          py: 0.85,
                          px: 1.5,
                        }}
                      >
                        {row.input.toLocaleString()}
                      </TableCell>
                      <TableCell
                        sx={{
                          fontSize: '12px',
                          fontFamily: fontFamilyMono,
                          fontVariantNumeric: 'tabular-nums',
                          py: 0.85,
                          px: 1.5,
                        }}
                      >
                        {row.output.toLocaleString()}
                      </TableCell>
                      <TableCell
                        sx={{
                          fontSize: '12px',
                          fontFamily: fontFamilyMono,
                          fontVariantNumeric: 'tabular-nums',
                          py: 0.85,
                          px: 1.5,
                        }}
                      >
                        {formatUsd(row.cost)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          )}
        </AccordionDetails>
      </Accordion>

      <ConfirmDialog
        open={resetMetricsOpen}
        title="Reset live run metrics?"
        message="This clears the current QC batch from Live Output and Export (same as Clean). Lifetime AI totals are not changed."
        confirmLabel="Reset metrics"
        cancelLabel="Keep run data"
        confirmColor="primary"
        onClose={() => setResetMetricsOpen(false)}
        onConfirm={() => void handleResetMetrics()}
      />

      <ConfirmDialog
        open={resetLifetimeOpen}
        title="Reset lifetime AI costs?"
        message="This permanently clears all persisted lifetime token totals and recalculates lifetime cost to $0.00. The current live run is not changed."
        confirmLabel="Reset lifetime data"
        cancelLabel="Keep lifetime totals"
        confirmColor="error"
        onClose={() => setResetLifetimeOpen(false)}
        onConfirm={handleResetLifetime}
      >
        <Alert severity="warning" sx={{ mt: 1.5, borderRadius: 0.5, fontSize: '11px', py: 0.25 }}>
          Warning: lifetime AI cost and token history will be erased. This cannot be undone and is only for
          resetting your visibility totals — it does not affect API billing with your provider.
        </Alert>
      </ConfirmDialog>
    </PageFrame>
  )
}
