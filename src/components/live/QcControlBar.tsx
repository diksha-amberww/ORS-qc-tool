import { Box, Button } from '@mui/material'
import type { QcProcessStatus } from '../../types/qc'

type QcControlBarProps = {
  status: QcProcessStatus
  onStart: () => void
  onPause: () => void
  onResume: () => void
  onStop: () => void
  /** When false, Start is hidden from the idle flow (e.g. batches begin on Upload). */
  allowStart?: boolean
}

/** Shared with Live Output header actions (Reset, row actions). */
export const liveOutputControlBtnSx = {
  height: 32,
  minWidth: 0,
  fontSize: '12px',
  fontWeight: 700,
  letterSpacing: '0.04em',
  lineHeight: 1,
  borderRadius: 0.5,
  px: 1.5,
  boxShadow: 'none',
  textTransform: 'uppercase',
} as const

/** Pure availability map — reusable for any vendor QC tool. */
export function getQcControlAvailability(status: QcProcessStatus) {
  const isIdleLike = status === 'idle' || status === 'done' || status === 'stopped'
  return {
    canStart: isIdleLike,
    canPause: status === 'running',
    canResume: status === 'paused',
    canStop: status === 'running' || status === 'paused',
  }
}

export function QcControlBar({
  status,
  onStart,
  onPause,
  onResume,
  onStop,
  allowStart = true,
}: QcControlBarProps) {
  const { canStart, canPause, canResume, canStop } = getQcControlAvailability(status)
  const canStartEffective = canStart && allowStart

  return (
    <Box
      sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}
      role="group"
      aria-label="QC process controls"
    >
      <Button
        variant="contained"
        disabled={!canStartEffective}
        onClick={onStart}
        aria-label="Start QC process"
        title={canStartEffective ? 'Start QC' : 'Start QC from Upload after validation'}
        sx={liveOutputControlBtnSx}
      >
        Start
      </Button>
      <Button
        variant="outlined"
        disabled={!canPause}
        onClick={onPause}
        aria-label="Pause QC process"
        title={canPause ? 'Pause QC' : 'Pause is only available while running'}
        sx={liveOutputControlBtnSx}
      >
        Pause
      </Button>
      <Button
        variant="outlined"
        disabled={!canResume}
        onClick={onResume}
        aria-label="Resume QC process"
        title={canResume ? 'Resume QC' : 'Resume is only available while paused'}
        sx={liveOutputControlBtnSx}
      >
        Resume
      </Button>
      <Button
        variant="outlined"
        disabled={!canStop}
        onClick={onStop}
        aria-label="Stop QC process"
        title={canStop ? 'Stop QC' : 'Stop is only available while running or paused'}
        sx={liveOutputControlBtnSx}
      >
        Stop
      </Button>
      <Button
        variant="contained"
        color="success"
        disabled={status !== 'done'}
        aria-live="polite"
        aria-label="QC batch finished"
        title={status === 'done' ? 'Batch finished' : 'Available when the batch completes'}
        sx={{
          ...liveOutputControlBtnSx,
          boxShadow: 'none',
          '&.Mui-disabled': {
            bgcolor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'action.disabledBackground',
            color: 'text.disabled',
          },
        }}
      >
        Done
      </Button>
    </Box>
  )
}
