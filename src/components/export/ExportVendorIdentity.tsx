import { Box, Chip, Typography } from '@mui/material'
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined'
import { useAppTheme } from '../../theme'
import { useQcToolVendorDisplayName } from '../../context/QcToolConfigContext'

export function ExportVendorIdentity() {
  const vendorDisplayName = useQcToolVendorDisplayName()
  const { mode } = useAppTheme()
  const isDark = mode === 'dark'

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 2,
        flexWrap: 'wrap',
        px: 2,
        py: 1.5,
        borderRadius: 2,
        border: '1px solid',
        borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
        bgcolor: isDark ? 'rgba(59,130,246,0.06)' : 'rgba(59,130,246,0.05)',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
        <Box
          sx={{
            width: 36,
            height: 36,
            borderRadius: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor: isDark ? 'rgba(59,130,246,0.15)' : 'rgba(59,130,246,0.12)',
            color: 'primary.main',
            flexShrink: 0,
          }}
        >
          <StorefrontOutlinedIcon sx={{ fontSize: 20 }} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', color: 'text.secondary' }}>
            ACTIVE VENDOR
          </Typography>
          <Typography
            sx={{
              fontSize: '15px',
              fontWeight: 650,
              letterSpacing: '-0.02em',
              lineHeight: 1.3,
              wordBreak: 'break-word',
            }}
          >
            {vendorDisplayName}
          </Typography>
        </Box>
      </Box>
      <Chip
        size="small"
        label="Export context"
        variant="outlined"
        sx={{ fontSize: '10px', fontWeight: 600, letterSpacing: '0.04em' }}
      />
    </Box>
  )
}
