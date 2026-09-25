import { useMemo } from 'react'
import { Box, Paper, Typography } from '@mui/material'
import { PageFrame } from '../components/layout/PageFrame'
import { useBatchDemo } from '../context/BatchDemoContext'
import { LIFETIME_BASELINE_USD } from '../data/sampleBatch'
import { formatUsd, HAIKU_INPUT_PER_M, HAIKU_OUTPUT_PER_M, tokenCostUsd } from '../utils/aiPricing'

export function AiCostsPage() {
  const { completed, total, running } = useBatchDemo()

  const { inputTokens, outputTokens, batchCost } = useMemo(() => {
    let input = 0
    let output = 0
    completed.forEach((r) => {
      input += r.inputTokens
      output += r.outputTokens
    })
    return { inputTokens: input, outputTokens: output, batchCost: tokenCostUsd(input, output) }
  }, [completed])

  const skuCount = completed.length
  const perSku = skuCount > 0 ? batchCost / skuCount : 0
  const per1000 = perSku * 1000
  const per10000 = perSku * 10000
  const lifetime = LIFETIME_BASELINE_USD + batchCost

  return (
    <PageFrame
      title="AI costs"
      subtitle={`Claude Haiku 4.5 · $${HAIKU_INPUT_PER_M}/M input · $${HAIKU_OUTPUT_PER_M}/M output`}
      actions={
        <Typography sx={{ fontSize: '11px', color: running ? 'primary.main' : 'text.secondary', fontWeight: 600 }}>
          {skuCount} / {total} SKUs in current batch
        </Typography>
      }
    >
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' }, gap: 1.5 }}>
        <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
          <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>THIS BATCH (LIVE)</Typography>
          <Typography sx={{ fontSize: '22px', fontWeight: 700, my: 0.5 }}>{formatUsd(batchCost)}</Typography>
          <Typography sx={{ fontSize: '12px', color: 'text.secondary' }}>
            {inputTokens.toLocaleString()} input · {outputTokens.toLocaleString()} output tokens
          </Typography>
        </Paper>
        <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
          <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>LIFETIME</Typography>
          <Typography sx={{ fontSize: '22px', fontWeight: 700, my: 0.5 }}>{formatUsd(lifetime)}</Typography>
          <Typography sx={{ fontSize: '12px', color: 'text.secondary' }}>
            Baseline {formatUsd(LIFETIME_BASELINE_USD)} + this batch
          </Typography>
        </Paper>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' }, gap: 1.5 }}>
        <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
          <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>AT ×1,000 SKUS</Typography>
          <Typography sx={{ fontSize: '20px', fontWeight: 700 }}>{skuCount > 0 ? formatUsd(per1000) : '—'}</Typography>
          <Typography sx={{ fontSize: '11px', color: 'text.secondary', mt: 0.5 }}>Scaled from current batch average</Typography>
        </Paper>
        <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
          <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'text.secondary' }}>AT ×10,000 SKUS</Typography>
          <Typography sx={{ fontSize: '20px', fontWeight: 700 }}>{skuCount > 0 ? formatUsd(per10000) : '—'}</Typography>
          <Typography sx={{ fontSize: '11px', color: 'text.secondary', mt: 0.5 }}>Updates as each SKU completes</Typography>
        </Paper>
      </Box>
    </PageFrame>
  )
}
