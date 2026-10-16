import { useCallback, useEffect, useRef, useState } from 'react'
import type { SxProps, Theme } from '@mui/material'

export const CLEAN_BUTTON_FLASH_MS = 420

function blueTint(theme: Theme, level: 'base' | 'hover' | 'pressed' | 'flash'): string {
  const dark = theme.palette.mode === 'dark'
  const alpha = dark
    ? { base: 0.12, hover: 0.18, pressed: 0.28, flash: 0.24 }
    : { base: 0.08, hover: 0.12, pressed: 0.2, flash: 0.16 }
  return `rgba(59,130,246,${alpha[level]})`
}

/** Matches the selected Text paste / File upload pill — blue border + tint; stronger on click flash. */
export function cleanActionButtonSx(active: boolean, base?: SxProps<Theme>): SxProps<Theme> {
  return {
    fontWeight: 600,
    color: 'primary.main',
    borderColor: 'primary.main',
    bgcolor: (theme) => blueTint(theme, active ? 'flash' : 'base'),
    boxShadow: active ? (theme) => `0 0 0 1px ${theme.palette.primary.main}` : 'none',
    transition: 'background-color 0.15s ease, box-shadow 0.15s ease',
    '&:hover': {
      borderColor: 'primary.main',
      bgcolor: (theme) => blueTint(theme, 'hover'),
    },
    '&:active': {
      bgcolor: (theme) => blueTint(theme, 'pressed'),
      boxShadow: (theme) => `0 0 0 1px ${theme.palette.primary.main}`,
    },
    '&.Mui-disabled': {
      opacity: 0.45,
      borderColor: 'divider',
      color: 'text.disabled',
      bgcolor: 'transparent',
      boxShadow: 'none',
    },
    ...base,
  }
}

export function useCleanButtonFlash() {
  const [active, setActive] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const pulse = useCallback(() => {
    setActive(true)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      setActive(false)
    }, CLEAN_BUTTON_FLASH_MS)
  }, [])

  return { active, pulse }
}
