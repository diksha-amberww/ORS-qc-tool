import { Box, Button } from '@mui/material'
import type { ExportVerdictCounts, ExportVerdictFilter } from '../../utils/qcExport'

const PRIMARY_FILTERS: { key: ExportVerdictFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pass', label: 'Pass' },
  { key: 'fail', label: 'Fail' },
  { key: 'manual', label: 'Manual' },
]

type VerdictFilterChipGroupProps = {
  value: ExportVerdictFilter
  onChange: (filter: ExportVerdictFilter) => void
  counts: ExportVerdictCounts
  disabled?: boolean
  isDark: boolean
  compact?: boolean
}

function filterButtonSx(
  selected: boolean,
  isDark: boolean,
  border: string,
  compact: boolean,
) {
  return {
    minHeight: compact ? 28 : 32,
    px: compact ? 1.1 : 1.35,
    py: compact ? 0.35 : 0.5,
    fontSize: compact ? '11px' : '12px',
    fontWeight: selected ? 700 : 600,
    lineHeight: 1.2,
    borderRadius: 0.5,
    border: '1px solid',
    borderColor: selected ? 'primary.main' : border,
    color: selected ? 'primary.main' : 'text.secondary',
    bgcolor: selected
      ? isDark
        ? 'rgba(59,130,246,0.14)'
        : 'rgba(59,130,246,0.08)'
      : 'transparent',
    boxShadow: 'none',
    textTransform: 'none' as const,
    transition: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease',
    '&:hover': {
      borderColor: selected ? 'primary.main' : border,
      bgcolor: selected
        ? isDark
          ? 'rgba(59,130,246,0.2)'
          : 'rgba(59,130,246,0.12)'
        : isDark
          ? 'rgba(255,255,255,0.04)'
          : 'rgba(15,23,42,0.04)',
    },
    '&.Mui-disabled': { opacity: 0.5 },
  }
}

export function VerdictFilterChipGroup({
  value,
  onChange,
  counts,
  disabled = false,
  isDark,
  compact = false,
}: VerdictFilterChipGroupProps) {
  const border = isDark ? '#2a2a2a' : 'rgba(15,23,42,0.12)'

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: compact ? 0.75 : 1 }}>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: compact ? 0.75 : 1,
        }}
      >
        {PRIMARY_FILTERS.map((option) => {
          const selected = value === option.key
          return (
            <Button
              key={option.key}
              size="small"
              variant="outlined"
              color="inherit"
              disabled={disabled}
              onClick={() => onChange(option.key)}
              sx={filterButtonSx(selected, isDark, border, compact)}
            >
              {option.label} ({counts[option.key]})
            </Button>
          )
        })}
      </Box>
      <Box>
        <Button
          size="small"
          variant="outlined"
          color="inherit"
          disabled={disabled}
          onClick={() => onChange('exceptions')}
          sx={filterButtonSx(value === 'exceptions', isDark, border, compact)}
        >
          Exceptions ({counts.exceptions})
        </Button>
      </Box>
    </Box>
  )
}
