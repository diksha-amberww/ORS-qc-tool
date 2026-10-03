import { useCallback, useEffect, useState } from 'react'
import {
  Box,
  Button,
  IconButton,
  Paper,
  TextField,
  Typography,
} from '@mui/material'
import AddOutlinedIcon from '@mui/icons-material/AddOutlined'
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined'
import { PageFrame } from '../components/layout/PageFrame'
import { useToast } from '../components/toast'
import { useBrandAliases } from '../context/BrandAliasContext'
import { useQcToolVendorDisplayName } from '../context/QcToolConfigContext'
import { createEmptyBrandAliasRow, normalizeBrandAliases } from '../utils/brandAliasStorage'
import type { BrandAlias } from '../types/brandAlias'

const sectionPaperSx = {
  p: { xs: 1.75, sm: 2 },
  borderRadius: 0.5,
  border: '1px solid',
  borderColor: 'divider',
  width: '100%',
  boxSizing: 'border-box',
} as const

const columnLabelSx = {
  fontSize: '10px',
  fontWeight: 700,
  letterSpacing: '0.06em',
  color: 'text.secondary',
} as const

const fieldSx = {
  '& .MuiInputBase-root': {
    borderRadius: 0.5,
    fontSize: '12px',
  },
}

export function BrandAliasPage() {
  const { aliases, saveAliases } = useBrandAliases()
  const vendorDisplayName = useQcToolVendorDisplayName()
  const { showToast } = useToast()
  const [draftRows, setDraftRows] = useState<BrandAlias[]>(() =>
    aliases.length > 0 ? aliases.map((row) => ({ ...row })) : [createEmptyBrandAliasRow()],
  )

  useEffect(() => {
    setDraftRows(
      aliases.length > 0 ? aliases.map((row) => ({ ...row })) : [createEmptyBrandAliasRow()],
    )
  }, [aliases])

  const updateRow = useCallback((id: string, patch: Partial<Pick<BrandAlias, 'amazonBrand' | 'vendorBrand'>>) => {
    setDraftRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    )
  }, [])

  const addRow = useCallback(() => {
    setDraftRows((prev) => [...prev, createEmptyBrandAliasRow()])
  }, [])

  const removeRow = useCallback((id: string) => {
    setDraftRows((prev) => {
      const next = prev.filter((row) => row.id !== id)
      return next.length > 0 ? next : [createEmptyBrandAliasRow()]
    })
  }, [])

  const handleSave = useCallback(() => {
    const normalized = normalizeBrandAliases(draftRows)
    const incomplete = draftRows.some((row) => {
      const amazon = row.amazonBrand.trim()
      const vendor = row.vendorBrand.trim()
      return (amazon && !vendor) || (!amazon && vendor)
    })
    if (incomplete) {
      showToast('Each row needs both Amazon Brand and Vendor Brand, or leave both empty', 'warning')
      return
    }
    saveAliases(normalized)
    setDraftRows(
      normalized.length > 0 ? normalized.map((row) => ({ ...row })) : [createEmptyBrandAliasRow()],
    )
    showToast(`Brand alias list saved · ${normalized.length} pair(s)`, 'success')
  }, [draftRows, saveAliases, showToast])

  return (
    <PageFrame
      title="Brand aliases"
      subtitle="Amazon brand ↔ vendor brand pairs that count as a match in QC."
    >
      <Paper sx={sectionPaperSx}>
        <Typography sx={{ fontSize: '12px', color: 'text.secondary', lineHeight: 1.55, maxWidth: '72ch' }}>
          When Amazon and {vendorDisplayName} use different brand strings for the same company, add a row
          here. QC treats that pair as Brand Result YES.
        </Typography>

        <Box
          sx={{
            mt: 2,
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 40px' },
            gap: { xs: 1, sm: 1.25 },
            alignItems: 'center',
          }}
        >
          <Typography sx={{ ...columnLabelSx, display: { xs: 'none', sm: 'block' } }}>
            AMAZON BRAND
          </Typography>
          <Typography sx={{ ...columnLabelSx, display: { xs: 'none', sm: 'block' } }}>
            VENDOR BRAND
          </Typography>
          <Box sx={{ display: { xs: 'none', sm: 'block' } }} />

          {draftRows.map((row) => (
            <Box
              key={row.id}
              sx={{
                display: 'contents',
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ ...columnLabelSx, display: { xs: 'block', sm: 'none' }, mb: 0.5 }}>
                  AMAZON BRAND
                </Typography>
                <TextField
                  size="small"
                  fullWidth
                  placeholder="As on Amazon"
                  value={row.amazonBrand}
                  onChange={(e) => updateRow(row.id, { amazonBrand: e.target.value })}
                  sx={fieldSx}
                />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ ...columnLabelSx, display: { xs: 'block', sm: 'none' }, mb: 0.5 }}>
                  VENDOR BRAND
                </Typography>
                <TextField
                  size="small"
                  fullWidth
                  placeholder="As on vendor site"
                  value={row.vendorBrand}
                  onChange={(e) => updateRow(row.id, { vendorBrand: e.target.value })}
                  sx={fieldSx}
                />
              </Box>
              <Box sx={{ display: 'flex', justifyContent: { xs: 'flex-end', sm: 'center' } }}>
                <IconButton
                  size="small"
                  aria-label="Remove row"
                  onClick={() => removeRow(row.id)}
                  sx={{
                    width: 32,
                    height: 32,
                    borderRadius: 0.5,
                    color: 'text.secondary',
                    '&:hover': { color: 'error.main', bgcolor: 'action.hover' },
                  }}
                >
                  <DeleteOutlineOutlinedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Box>
            </Box>
          ))}
        </Box>

        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 2.25 }}>
          <Button
            variant="outlined"
            color="inherit"
            startIcon={<AddOutlinedIcon sx={{ fontSize: 16 }} />}
            onClick={addRow}
            sx={{
              height: 32,
              fontSize: '12px',
              fontWeight: 600,
              borderRadius: 0.5,
              textTransform: 'none',
            }}
          >
            Add row
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            sx={{
              height: 32,
              fontSize: '12px',
              fontWeight: 700,
              letterSpacing: '0.02em',
              borderRadius: 0.5,
              boxShadow: 'none',
              textTransform: 'none',
            }}
          >
            Save list
          </Button>
        </Box>
      </Paper>
    </PageFrame>
  )
}
