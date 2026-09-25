import {
  Dialog,
  DialogContent,
  DialogTitle,
  Box,
  Typography,
  Table,
  TableBody,
  TableRow,
  TableCell,
  IconButton,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import type { SampleQcRow } from '../../data/sampleBatch'

type ComparisonDialogProps = {
  open: boolean
  row: SampleQcRow | null
  onClose: () => void
}

function ImagePlaceholder({ label }: { label: string }) {
  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 140,
        borderRadius: 0.5,
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'action.hover',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.06em', color: 'text.secondary' }}>{label}</Typography>
    </Box>
  )
}

export function ComparisonDialog({ open, row, onClose }: ComparisonDialogProps) {
  if (!row) return null

  const fields = [
    ['Title', row.vendorTitle, row.amazonTitle],
    ['Model', row.vendorModel, row.amazonModel],
    ['Pack size', row.vendorPack, row.amazonPack],
    ['Price', row.vendorPrice, row.amazonPrice],
    ['UPC', row.vendorUpc, row.amazonUpc],
  ]

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth slotProps={{ paper: { sx: { borderRadius: 0.5 } } }}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '14px', fontWeight: 700, py: 1.5 }}>
        {row.referenceId} · {row.vendorSku} · {row.amazonAsin}
        <IconButton size="small" onClick={onClose} aria-label="Close">
          <CloseIcon sx={{ fontSize: 18 }} />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ pt: 0 }}>
        <Box sx={{ display: 'flex', gap: 1.5, mb: 2 }}>
          <ImagePlaceholder label="Vendor" />
          <ImagePlaceholder label="Amazon" />
        </Box>
        <Table size="small">
          <TableBody>
            {fields.map(([label, vendor, amazon]) => (
              <TableRow key={label}>
                <TableCell sx={{ fontSize: '11px', fontWeight: 700, width: 88, borderColor: 'divider' }}>{label}</TableCell>
                <TableCell sx={{ fontSize: '12px', borderColor: 'divider' }}>{vendor}</TableCell>
                <TableCell sx={{ fontSize: '12px', borderColor: 'divider' }}>{amazon}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Typography sx={{ fontSize: '11px', color: 'text.secondary', mt: 1.5 }}>
          Verdict: {row.verdict.replace('_', ' ')}
        </Typography>
      </DialogContent>
    </Dialog>
  )
}
