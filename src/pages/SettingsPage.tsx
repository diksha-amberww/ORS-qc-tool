import { useMemo, useState, type ReactNode } from 'react'
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Paper,
  Slider,
  Switch,
  TextField,
  Typography,
} from '@mui/material'
import { PageFrame } from '../components/layout/PageFrame'
import { ConfirmDialog } from '../components/confirm'
import { useSettings } from '../context/SettingsContext'
import { useAppTheme } from '../theme'
import { fontFamilyMono } from '../theme/typography'
import { QC_THRESHOLD_KEYS, SCRAPING_BEHAVIOR_KEYS } from '../types/settings'

const sectionPaperSx = {
  p: { xs: 1.75, sm: 2 },
  borderRadius: 0.5,
  border: '1px solid',
  borderColor: 'divider',
  width: '100%',
  boxSizing: 'border-box',
}

const sectionTitleSx = {
  fontSize: '11px',
  fontWeight: 700,
  letterSpacing: '0.04em',
  color: 'text.secondary',
}

const sectionDescSx = {
  fontSize: '12px',
  color: 'text.secondary',
  mt: 0.35,
  lineHeight: 1.55,
  maxWidth: '72ch',
}

const fieldSx = {
  '& .MuiInputBase-root': {
    borderRadius: 0.5,
    fontSize: '12px',
  },
  '& .MuiInputBase-input': {
    fontVariantNumeric: 'tabular-nums',
  },
}

const thresholdSliderSx = {
  mt: 0.25,
  mb: 0.5,
  px: 0.25,
  '& .MuiSlider-rail': {
    opacity: 1,
    height: 8,
    borderRadius: 4,
    bgcolor: 'action.selected',
  },
  '& .MuiSlider-track': {
    height: 8,
    borderRadius: 4,
    border: 'none',
  },
  '& .MuiSlider-thumb': {
    width: 18,
    height: 18,
    border: '2px solid',
    borderColor: 'background.paper',
    boxShadow: 1,
    '&:hover, &.Mui-focusVisible': {
      boxShadow: (theme: { palette: { mode: string } }) =>
        theme.palette.mode === 'dark'
          ? '0 0 0 7px rgba(59, 130, 246, 0.2)'
          : '0 0 0 7px rgba(37, 99, 235, 0.14)',
    },
  },
}

const THRESHOLD_LABELS: Record<(typeof QC_THRESHOLD_KEYS)[number], string> = {
  priceVariancePercent: 'Price Variance',
  titleSimilarityPercent: 'Title Similarity',
  imageSimilarityPercent: 'Image Similarity',
}

const THRESHOLD_HINTS: Record<(typeof QC_THRESHOLD_KEYS)[number], string> = {
  priceVariancePercent: 'Maximum allowed price difference between vendor and listing.',
  titleSimilarityPercent: 'Minimum title match score required to pass QC.',
  imageSimilarityPercent: 'Minimum image match score required to pass QC.',
}

const BEHAVIOR_LABELS: Record<(typeof SCRAPING_BEHAVIOR_KEYS)[number], string> = {
  reuseVendorSession: 'Reuse Vendor Session',
  headlessScraping: 'Headless Scraping',
}

const BEHAVIOR_HINTS: Record<(typeof SCRAPING_BEHAVIOR_KEYS)[number], string> = {
  reuseVendorSession:
    'Reuse an existing authenticated vendor session when available instead of logging in again for every run.',
  headlessScraping:
    'Run the vendor browser in headless mode. Turn off to show the browser window for login and scraping.',
}

function SettingsSection({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <Paper sx={sectionPaperSx}>
      <Typography sx={sectionTitleSx}>{title}</Typography>
      {description ? <Typography sx={sectionDescSx}>{description}</Typography> : null}
      <Box sx={{ mt: description ? 1.75 : 1.25, width: '100%' }}>{children}</Box>
    </Paper>
  )
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

function QcThresholdSlider({
  label,
  hint,
  value,
  onChange,
}: {
  label: string
  hint: string
  value: number
  onChange: (value: number) => void
}) {
  return (
    <Box
      sx={{
        py: 1.25,
        px: 1.5,
        borderRadius: 0.5,
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'action.hover',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          mb: 0.25,
        }}
      >
        <Typography sx={{ fontSize: '12px', fontWeight: 600, color: 'text.primary', lineHeight: 1.35 }}>
          {label}
        </Typography>
        <Typography
          component="span"
          sx={{
            fontSize: '14px',
            fontWeight: 700,
            fontFamily: fontFamilyMono,
            fontVariantNumeric: 'tabular-nums',
            color: 'primary.main',
            minWidth: 44,
            textAlign: 'right',
            flexShrink: 0,
          }}
        >
          {value}%
        </Typography>
      </Box>
      <Slider
        value={value}
        min={0}
        max={100}
        step={1}
        aria-label={label}
        valueLabelDisplay="off"
        onChange={(_, next) => onChange(clampPercent(next as number))}
        sx={thresholdSliderSx}
      />
      <Typography sx={{ fontSize: '11px', color: 'text.secondary', lineHeight: 1.5, mt: 0.25 }}>
        {hint}
      </Typography>
    </Box>
  )
}

export function SettingsPage() {
  const { mode, setMode } = useAppTheme()
  const { settings, updateSettings, resetSettings } = useSettings()
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false)

  const thresholdFields = useMemo(
    () =>
      QC_THRESHOLD_KEYS.map((key) => ({
        key,
        label: THRESHOLD_LABELS[key],
        hint: THRESHOLD_HINTS[key],
        value: settings[key],
      })),
    [settings],
  )

  const handleThresholdChange = (key: (typeof QC_THRESHOLD_KEYS)[number], value: number) => {
    updateSettings({ [key]: clampPercent(value) })
  }

  return (
    <PageFrame
      title="Settings"
      subtitle="QC thresholds, scraping behavior, and appearance."
    >
      <Box
        sx={{
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          flex: 1,
          minWidth: 0,
        }}
      >
        <SettingsSection
          title="APPEARANCE"
          description={`Theme is ${mode}. The header toggle uses the same switch.`}
        >
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
              gap: 1.5,
              width: '100%',
            }}
          >
            <TextField
              select
              size="small"
              fullWidth
              label="Theme"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'light' | 'dark')}
              sx={fieldSx}
            >
              <MenuItem value="dark" sx={{ fontSize: '12px' }}>Dark</MenuItem>
              <MenuItem value="light" sx={{ fontSize: '12px' }}>Light</MenuItem>
            </TextField>
            <TextField
              select
              size="small"
              fullWidth
              label="Default export format"
              defaultValue="xlsx"
              sx={fieldSx}
            >
              <MenuItem value="xlsx" sx={{ fontSize: '12px' }}>Excel (.xlsx)</MenuItem>
              <MenuItem value="csv" sx={{ fontSize: '12px' }}>CSV (.csv)</MenuItem>
            </TextField>
          </Box>
        </SettingsSection>

        <SettingsSection
          title="QC THRESHOLDS"
          description="Shared by live QC and Sandbox comparisons. Values save automatically (0–100%)."
        >
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: '1fr',
              gap: 2,
              width: '100%',
            }}
          >
            {thresholdFields.map((field) => (
              <QcThresholdSlider
                key={field.key}
                label={field.label}
                hint={field.hint}
                value={field.value}
                onChange={(value) => handleThresholdChange(field.key, value)}
              />
            ))}
          </Box>
        </SettingsSection>

        <SettingsSection title="SCRAPING / PROCESSING BEHAVIOR">
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: '1fr',
              gap: 0,
              width: '100%',
            }}
          >
            {SCRAPING_BEHAVIOR_KEYS.map((key, index) => (
              <Box
                key={key}
                sx={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 1.25,
                  py: 1.5,
                  borderTop: index > 0 ? '1px solid' : 'none',
                  borderColor: 'divider',
                  minWidth: 0,
                }}
              >
                <Switch
                  checked={settings[key]}
                  onChange={(e) => updateSettings({ [key]: e.target.checked })}
                  sx={{ mt: 0.1, flexShrink: 0 }}
                />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontSize: '12px', fontWeight: 600, lineHeight: 1.4 }}>
                    {BEHAVIOR_LABELS[key]}
                  </Typography>
                  <Typography sx={{ fontSize: '11px', color: 'text.secondary', mt: 0.4, lineHeight: 1.55 }}>
                    {BEHAVIOR_HINTS[key]}
                  </Typography>
                </Box>
              </Box>
            ))}
          </Box>
        </SettingsSection>

        <Paper
          sx={{
            ...sectionPaperSx,
            display: 'flex',
            alignItems: { xs: 'flex-start', sm: 'center' },
            justifyContent: 'space-between',
            gap: 2,
            flexWrap: 'wrap',
          }}
        >
          <Box sx={{ flex: 1, minWidth: { xs: '100%', sm: 'min(100%, 480px)' } }}>
            <Typography sx={sectionTitleSx}>RESET SETTINGS</Typography>
            <Typography sx={{ ...sectionDescSx, maxWidth: 'none' }}>
              Restore QC thresholds and scraping behavior to their defaults.
            </Typography>
          </Box>
          <Button
            variant="outlined"
            size="small"
            color="error"
            onClick={() => setResetConfirmOpen(true)}
            sx={{
              height: 32,
              minWidth: 132,
              fontSize: '11px',
              fontWeight: 600,
              borderRadius: 0.5,
              flexShrink: 0,
              alignSelf: { xs: 'stretch', sm: 'center' },
            }}
          >
            Reset settings
          </Button>
        </Paper>
      </Box>

      <ConfirmDialog
        open={resetConfirmOpen}
        title="Reset settings to defaults?"
        message="This restores QC thresholds and scraping behavior on this device. Theme and export format are not changed."
        confirmLabel="Reset settings"
        cancelLabel="Keep current settings"
        confirmColor="error"
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={resetSettings}
      >
        <Alert severity="warning" sx={{ mt: 1.5, borderRadius: 0.5, fontSize: '11px', py: 0.25 }}>
          Price Variance 15% · Title Similarity 70% · Image Similarity 70% · Reuse Vendor Session ON ·
          Headless Scraping ON
        </Alert>
      </ConfirmDialog>
    </PageFrame>
  )
}
