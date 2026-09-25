import { MenuItem, Paper, TextField, Typography } from '@mui/material'
import { PageFrame } from '../components/layout/PageFrame'
import { useAppTheme } from '../theme'

export function SettingsPage() {
  const { mode, setMode } = useAppTheme()
  return (
    <PageFrame title="Settings" subtitle="Appearance and export defaults.">
      <Paper sx={{ p: 2, borderRadius: 0.5, border: '1px solid', borderColor: 'divider', display: 'grid', gap: 1.5, maxWidth: 420 }}>
        <Typography sx={{ fontSize: '12px', color: 'text.secondary' }}>Theme is {mode}. The header toggle uses the same switch.</Typography>
        <TextField select size="small" label="Theme" value={mode} onChange={(e) => setMode(e.target.value as 'light' | 'dark')} sx={{ '& .MuiInputBase-root': { borderRadius: 0.5, fontSize: '12px' } }}>
          <MenuItem value="dark" sx={{ fontSize: '12px' }}>Dark</MenuItem>
          <MenuItem value="light" sx={{ fontSize: '12px' }}>Light</MenuItem>
        </TextField>
        <TextField select size="small" label="Default export format" defaultValue="xlsx" sx={{ '& .MuiInputBase-root': { borderRadius: 0.5, fontSize: '12px' } }}>
          <MenuItem value="xlsx" sx={{ fontSize: '12px' }}>Excel (.xlsx)</MenuItem>
          <MenuItem value="csv" sx={{ fontSize: '12px' }}>CSV (.csv)</MenuItem>
        </TextField>
      </Paper>
    </PageFrame>
  )
}
