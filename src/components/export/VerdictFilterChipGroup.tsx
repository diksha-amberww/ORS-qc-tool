import { Box, Button, Typography } from '@mui/material'
import type { ExportVerdictCounts, ExportVerdictFilter } from '../../utils/qcExport'

const FILTER_OPTIONS: { key: ExportVerdictFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pass', label: 'Pass' },
  { key: 'fail', label: 'Fail' },
  { key: 'manual', label: 'Manual' },
  { key: 'exceptions', label: 'Exceptions' },
]

type VerdictFilterChipGroupProps = {
  value: ExportVerdictFilter
  onChange: (filter: ExportVerdictFilter) => void
  counts: ExportVerdictCounts
  disabled?: boolean
  isDark: boolean
}

function chipSx(selected: boolean, isDark: boolean) {
  return {
    minHeight: 36,
    px: 2,
    py: 0.75,
    borderRadius: 999,
    fontSize: '12px',
    fontWeight: selected ? 600 : 500,
    lineHeight: 1.25,
    textTransform: 'none',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 0.75,
    border: '1px solid',
    borderColor: selected ? 'primary.main' : isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
    bgcolor: selected
      ? isDark
        ? 'rgba(59,130,246,0.18)'
        : 'rgba(59,130,246,0.1)'
      : isDark
        ? 'rgba(255,255,255,0.02)'
        : 'transparent',
    color: selected ? (isDark ? '#e0f2fe' : 'primary.dark') : 'text.secondary',
    boxShadow: selected ? (isDark ? '0 0 0 1px rgba(59,130,246,0.2)' : 'none') : 'none',
    transition: 'background-color 120ms ease, border-color 120ms ease',
    '&:hover': {
      bgcolor: selected
        ? isDark
          ? 'rgba(59,130,246,0.22)'
          : 'rgba(59,130,246,0.14)'
        : isDark
          ? 'rgba(255,255,255,0.06)'
          : 'rgba(15,23,42,0.05)',
      borderColor: selected ? 'primary.main' : isDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.16)',
    },
  } as const
}

export function VerdictFilterChipGroup({
  value,
  onChange,
  counts,
  disabled = false,
  isDark,
}: VerdictFilterChipGroupProps) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 1.25,
        p: 1.25,
        borderRadius: 2,
        bgcolor: isDark ? 'rgba(0,0,0,0.22)' : 'rgba(15,23,42,0.04)',
      }}
    >
      {FILTER_OPTIONS.map((option) => {
        const selected = value === option.key
        return (
          <Button
            key={option.key}
            size="small"
            disabled={disabled}
            onClick={() => onChange(option.key)}
            sx={chipSx(selected, isDark)}
          >
            <Typography component="span" sx={{ fontSize: 'inherit', fontWeight: 'inherit', lineHeight: 'inherit' }}>
              {option.label}
            </Typography>
            <Typography
              component="span"
              sx={{
                fontSize: '11px',
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                opacity: selected ? 0.95 : 0.65,
                minWidth: '1.25em',
                textAlign: 'center',
              }}
            >
              {counts[option.key]}
            </Typography>
          </Button>
        )
      })}
    </Box>
  )
}
