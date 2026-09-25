import { Paper, Table, TableBody, TableCell, TableHead, TableRow } from '@mui/material'
import { PageFrame } from '../components/layout/PageFrame'

const runs = [
  ['BATCH-001', 'Batch', '12:05', '12', '—', 'Done'],
  ['BATCH-002', 'Batch', '09:41', '8', '—', 'Done'],
  ['SBX-01', 'Sandbox', 'Yesterday', '1', '—', 'Done'],
]

export function LogsPage() {
  return (
    <PageFrame title="Logs" subtitle="Finished batch and sandbox runs.">
      <Paper sx={{ borderRadius: 0.5, border: '1px solid', borderColor: 'divider' }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              {['Batch', 'Type', 'When', 'Rows', 'Notes', 'Status'].map((h) => (
                <TableCell key={h} sx={{ fontSize: '11px', fontWeight: 700 }}>{h}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {runs.map((row) => (
              <TableRow key={row[0]}>
                {row.map((cell) => <TableCell key={String(cell)} sx={{ fontSize: '12px' }}>{cell}</TableCell>)}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>
    </PageFrame>
  )
}
