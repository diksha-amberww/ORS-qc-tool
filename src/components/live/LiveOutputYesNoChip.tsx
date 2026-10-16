import { memo } from 'react'
import { Chip, useTheme, type SxProps, type Theme } from '@mui/material'
import type { LiveCompareResult } from '../../utils/liveOutputTable'

function yesNoChipSx(value: LiveCompareResult, isDark: boolean): SxProps<Theme> {
  if (value === '—') {
    return {
      height: 20,
      fontSize: '9.5px',
      fontWeight: 700,
      borderRadius: 0.5,
      color: 'text.disabled',
      border: '1px solid',
      borderColor: 'divider',
      bgcolor: 'transparent',
      '& .MuiChip-label': { px: 0.65 },
    }
  }

  const tone = value === 'YES' ? 'success' : 'error'
  if (!isDark) {
    return {
      height: 20,
      fontSize: '9.5px',
      fontWeight: 700,
      borderRadius: 0.5,
      '& .MuiChip-label': { px: 0.65 },
    }
  }

  return {
    height: 20,
    fontSize: '9.5px',
    fontWeight: 700,
    borderRadius: 0.5,
    bgcolor: 'transparent',
    border: '1px solid',
    borderColor: `${tone}.main`,
    color: `${tone}.main`,
    '& .MuiChip-label': { px: 0.65, color: 'inherit' },
  }
}

export const LiveOutputYesNoChip = memo(function LiveOutputYesNoChip({
  value,
}: {
  value: LiveCompareResult
}) {
  const theme = useTheme()
  const isDark = theme.palette.mode === 'dark'

  if (value === '—') {
    return <Chip size="small" label="—" variant="outlined" sx={yesNoChipSx(value, isDark)} />
  }

  return (
    <Chip
      size="small"
      label={value}
      color={value === 'YES' ? 'success' : 'error'}
      variant={isDark ? 'outlined' : 'filled'}
      sx={yesNoChipSx(value, isDark)}
    />
  )
})
