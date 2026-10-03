import { Box, Paper, Typography } from '@mui/material'
import { useQcToolVendorDisplayName } from '../../context/QcToolConfigContext'

export function ExportVendorIdentity() {
  const vendorDisplayName = useQcToolVendorDisplayName()

  return (
    <Paper
      sx={{
        p: { xs: 1.75, sm: 2 },
        borderRadius: 0.5,
        border: '1px solid',
        borderColor: 'divider',
        height: '100%',
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
      }}
    >
      <Box sx={{ px: 1, textAlign: 'center', minWidth: 0, width: '100%' }}>
        <Typography
          sx={{
            fontSize: '12px',
            fontWeight: 600,
            lineHeight: 1.45,
            color: 'text.primary',
            wordBreak: 'break-word',
          }}
        >
          {vendorDisplayName}
        </Typography>
      </Box>
    </Paper>
  )
}
