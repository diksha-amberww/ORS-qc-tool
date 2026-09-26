import { memo } from 'react'
import { Box, Tooltip, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { formatQcToolCodename, QC_TOOL_CODENAME_LENGTH } from '../../config/qcTool'
import { useQcToolCodename } from '../../context/QcToolConfigContext'
import { useAppTheme } from '../../theme'
import { fontFamilyMono } from '../../theme/typography'

/** Fixed pixel width for 4 monospace characters — layout does not shift when codename changes. */
const CODENAME_BOX_WIDTH_PX = 52

export type QcToolCodenameProps = {
  /** Override context codename (e.g. Storybook); must be configurable to four characters. */
  codename?: string
  tooltip?: string
}

export const QcToolCodename = memo(function QcToolCodename({
  codename: codenameProp,
  tooltip = 'QC tool codename',
}: QcToolCodenameProps) {
  const contextCodename = useQcToolCodename()
  const { mode } = useAppTheme()
  const isDark = mode === 'dark'
  const display = codenameProp != null ? formatQcToolCodename(codenameProp) : contextCodename

  return (
    <Tooltip title={tooltip}>
      <Box
        component="span"
        aria-label={`${tooltip}: ${display.trim() || '—'}`}
        sx={(theme) => ({
          width: CODENAME_BOX_WIDTH_PX,
          minWidth: CODENAME_BOX_WIDTH_PX,
          maxWidth: CODENAME_BOX_WIDTH_PX,
          height: 28,
          flexShrink: 0,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 0.5,
          border: '1px solid',
          borderColor: alpha(theme.palette.primary.main, isDark ? 0.42 : 0.32),
          bgcolor: alpha(theme.palette.primary.main, isDark ? 0.18 : 0.1),
          boxSizing: 'border-box',
        })}
      >
        <Typography
          component="span"
          sx={(theme) => ({
            width: '100%',
            textAlign: 'center',
            fontFamily: fontFamilyMono,
            fontSize: '11px',
            fontWeight: 700,
            letterSpacing: '0.1em',
            lineHeight: 1,
            color: isDark ? theme.palette.primary.light : theme.palette.primary.dark,
            userSelect: 'none',
            whiteSpace: 'pre',
          })}
        >
          {display.slice(0, QC_TOOL_CODENAME_LENGTH)}
        </Typography>
      </Box>
    </Tooltip>
  )
})
