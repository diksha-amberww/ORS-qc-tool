import { useCallback, useState } from 'react'
import {
  Box,
  Button,
  Paper,
  TextField,
  Typography,
} from '@mui/material'
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined'
import { PageFrame } from '../components/layout/PageFrame'
import { useBrandAliases } from '../context/BrandAliasContext'
import { useAppTheme } from '../theme'
import { isCaseInsensitiveBrandMatch } from '../utils/brandCompanyMatch'
import {
  createEmptyBrandAliasRow,
  isDuplicateBrandPair,
  normalizeBrandAliases,
} from '../utils/brandAliasStorage'

const sectionPaperSx = {
  p: { xs: 1.75, sm: 2 },
  borderRadius: 0.5,
  border: '1px solid',
  borderColor: 'divider',
  width: '100%',
  boxSizing: 'border-box',
} as const

const fieldSx = {
  '& .MuiInputBase-root': {
    borderRadius: 0.5,
    fontSize: '12px',
  },
  '& .MuiInputLabel-root': {
    fontSize: '12px',
  },
}

function thinScrollbarSx(isDark: boolean) {
  return {
    scrollbarWidth: 'thin' as const,
    scrollbarColor: isDark ? 'rgba(82,82,91,0.85) transparent' : 'rgba(148,163,184,0.7) transparent',
    '&::-webkit-scrollbar': { width: 5, height: 5 },
    '&::-webkit-scrollbar-track': { background: 'transparent', marginBlock: 6 },
    '&::-webkit-scrollbar-thumb': {
      backgroundColor: isDark ? 'rgba(82,82,91,0.9)' : 'rgba(148,163,184,0.75)',
      borderRadius: 999,
      border: '1px solid transparent',
      backgroundClip: 'padding-box',
    },
    '&::-webkit-scrollbar-thumb:hover': {
      backgroundColor: isDark ? 'rgba(113,113,122,0.95)' : 'rgba(100,116,139,0.85)',
    },
    '&::-webkit-scrollbar-corner': { background: 'transparent' },
  }
}

type InlineMessage = {
  tone: 'success' | 'warning'
  text: string
}

export function BrandAliasPage() {
  const { aliases, saveAliases } = useBrandAliases()
  const { mode } = useAppTheme()
  const isDark = mode === 'dark'

  const [vendorBrand, setVendorBrand] = useState('')
  const [amazonBrand, setAmazonBrand] = useState('')
  const [message, setMessage] = useState<InlineMessage | null>(null)

  const handleSavePair = useCallback(() => {
    const vendor = vendorBrand.trim()
    const amazon = amazonBrand.trim()

    if (!vendor || !amazon) {
      setMessage({
        tone: 'warning',
        text: 'Enter both the vendor brand and the Amazon brand',
      })
      return
    }

    if (isDuplicateBrandPair(vendor, amazon, aliases)) {
      setMessage({
        tone: 'warning',
        text: 'That pair is already saved',
      })
      return
    }

    // Normalized equals (PORTER CABLE / PORTER-CABLE) already MATCH — save display pair once.
    if (isCaseInsensitiveBrandMatch(vendor, amazon)) {
      const next = normalizeBrandAliases([
        { ...createEmptyBrandAliasRow(), vendorBrand: vendor, amazonBrand: amazon },
        ...aliases,
      ])
      saveAliases(next)
      setVendorBrand('')
      setAmazonBrand('')
      setMessage({
        tone: 'success',
        text: 'Matched and saved (same brand after normalizing letters/numbers)',
      })
      return
    }

    const next = normalizeBrandAliases([
      { ...createEmptyBrandAliasRow(), vendorBrand: vendor, amazonBrand: amazon },
      ...aliases,
    ])
    saveAliases(next)
    setVendorBrand('')
    setAmazonBrand('')
    setMessage({ tone: 'success', text: 'Pair saved' })
  }, [aliases, amazonBrand, saveAliases, vendorBrand])

  const handleDelete = useCallback(
    (id: string) => {
      saveAliases(aliases.filter((row) => row.id !== id))
      setMessage(null)
    },
    [aliases, saveAliases],
  )

  return (
    <PageFrame
      title="Brand Filter"
      subtitle="QC matches brands after removing spaces, hyphens, and symbols (PORTER CABLE = PORTER-CABLE). Save other trade-name pairs that still need a manual link."
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Paper sx={sectionPaperSx}>
          <Typography sx={{ fontSize: '14px', fontWeight: 700, letterSpacing: '-0.01em' }}>
            Brand filter
          </Typography>
          <Typography sx={{ fontSize: '12px', color: 'text.secondary', lineHeight: 1.55, mt: 0.75, maxWidth: '72ch' }}>
            Names that match after normalizing letters and numbers (DEWALT ↔ DeWalt, PORTER CABLE ↔
            PORTER-CABLE) are matched and saved automatically. Use this list for other trade names that
            still need a manual link.
          </Typography>

          <Box
            sx={{
              mt: 2,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 1,
            }}
          >
            <TextField
              size="small"
              label="Vendor brand"
              placeholder="As on vendor site"
              value={vendorBrand}
              onChange={(e) => {
                setVendorBrand(e.target.value)
                setMessage(null)
              }}
              sx={{ ...fieldSx, flex: '1 1 160px', minWidth: 0 }}
            />
            <Typography
              aria-hidden
              sx={{
                fontSize: '16px',
                fontWeight: 700,
                color: 'text.secondary',
                flexShrink: 0,
                px: 0.25,
                lineHeight: 1,
              }}
            >
              =
            </Typography>
            <TextField
              size="small"
              label="Amazon brand"
              placeholder="As on Amazon"
              value={amazonBrand}
              onChange={(e) => {
                setAmazonBrand(e.target.value)
                setMessage(null)
              }}
              sx={{ ...fieldSx, flex: '1 1 160px', minWidth: 0 }}
            />
            <Button
              variant="contained"
              onClick={handleSavePair}
              sx={{
                height: 36,
                fontSize: '12px',
                fontWeight: 700,
                letterSpacing: '0.02em',
                borderRadius: 0.5,
                boxShadow: 'none',
                textTransform: 'none',
                flexShrink: 0,
                px: 1.75,
              }}
            >
              Save pair
            </Button>
          </Box>

          {message ? (
            <Typography
              sx={{
                mt: 1.25,
                fontSize: '12px',
                fontWeight: 600,
                color: message.tone === 'success' ? 'success.main' : 'warning.main',
              }}
            >
              {message.text}
            </Typography>
          ) : null}
        </Paper>

        <Paper sx={{ ...sectionPaperSx, display: 'flex', flexDirection: 'column', maxHeight: 420 }}>
          <Typography sx={{ fontSize: '14px', fontWeight: 700, letterSpacing: '-0.01em', mb: 1.25 }}>
            Saved pairs ({aliases.length})
          </Typography>

          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              overflow: 'auto',
              ...thinScrollbarSx(isDark),
            }}
          >
            {aliases.length === 0 ? (
              <Typography sx={{ fontSize: '12px', color: 'text.secondary', py: 1.5 }}>
                No pairs saved yet. Saved pairs show up here.
              </Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                {aliases.map((row) => (
                  <Box
                    key={row.id}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(0, 1fr) auto',
                      gap: 1,
                      alignItems: 'center',
                      py: 1,
                      borderTop: '1px solid',
                      borderColor: 'divider',
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: '13px',
                        fontWeight: 500,
                        minWidth: 0,
                        wordBreak: 'break-word',
                      }}
                    >
                      {row.vendorBrand}
                      <Box component="span" sx={{ color: 'text.secondary', px: 0.75, fontWeight: 600 }}>
                        =
                      </Box>
                      {row.amazonBrand}
                    </Typography>
                    <Button
                      size="small"
                      color="inherit"
                      startIcon={<DeleteOutlineOutlinedIcon sx={{ fontSize: 16 }} />}
                      onClick={() => handleDelete(row.id)}
                      sx={{
                        height: 28,
                        fontSize: '11px',
                        fontWeight: 600,
                        borderRadius: 0.5,
                        textTransform: 'none',
                        color: 'text.secondary',
                        '&:hover': { color: 'error.main', bgcolor: 'action.hover' },
                      }}
                    >
                      Delete
                    </Button>
                  </Box>
                ))}
              </Box>
            )}
          </Box>
        </Paper>
      </Box>
    </PageFrame>
  )
}
