import React from 'react'
import { Box, Typography } from '@mui/material'

interface PageFrameProps {
  title: string
  subtitle: string
  actions?: React.ReactNode
  children: React.ReactNode
}

export const PageFrame: React.FC<PageFrameProps> = ({ title, subtitle, actions, children }) => (
  <Box sx={{ p: { xs: 2, md: 2.5 }, height: '100%', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: { xs: 'flex-start', sm: 'center' }, gap: 1.5, flexDirection: { xs: 'column', sm: 'row' } }}>
      <Box>
        <Typography sx={{ fontWeight: 700, fontSize: '18px', letterSpacing: '-0.01em' }}>{title}</Typography>
        <Typography sx={{ color: 'text.secondary', fontSize: '12px' }}>{subtitle}</Typography>
      </Box>
      {actions && <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>{actions}</Box>}
    </Box>
    {children}
  </Box>
)
