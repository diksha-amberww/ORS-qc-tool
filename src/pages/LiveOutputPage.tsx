import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { PageFrame } from '../components/layout/PageFrame'
import { Pagination, DEFAULT_PAGE_SIZE_OPTIONS } from '../components/pagination'
import { useBatchActions, useBatchDemo } from '../context/BatchDemoContext'
import { useErrorEngine } from '../context/ErrorEngineContext'
import { ComparisonDialog } from '../components/compare/ComparisonDialog'
import { LiveOutputYesNoChip } from '../components/live/LiveOutputYesNoChip'
import { QcControlBar, liveOutputControlBtnSx } from '../components/live/QcControlBar'
import { QcVerdictChip } from '../components/status'
import { getLiveOutputDetail, getLiveOutputPage } from '../services/qcLiveOutputApi'
import { useAppTheme } from '../theme'
import type { LiveOutputRowSummary, QcResult } from '../types/qc'
import { liveOutputComparisonColumns } from '../utils/liveOutputTable'

const PAGE_SIZE_OPTIONS = [...DEFAULT_PAGE_SIZE_OPTIONS]
const DEFAULT_PAGE_SIZE = 25
const TABLE_COLUMN_COUNT = 12

const headCellSx = {
  fontSize: '10px',
  fontWeight: 700,
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  whiteSpace: 'nowrap',
  py: 1.15,
  px: 1.25,
  borderBottom: '1px solid',
  borderColor: 'divider',
  bgcolor: 'background.paper',
  color: 'text.secondary',
} as const

const bodyCellSx = {
  fontSize: '11.5px',
  py: 0.85,
  px: 1.25,
  borderBottom: '1px solid',
  borderColor: 'divider',
  verticalAlign: 'middle',
} as const

const sourceCellSx = { ...bodyCellSx, fontSize: '11px', color: 'text.secondary' } as const
const monoCellSx = { ...bodyCellSx, fontFamily: 'monospace', fontSize: '11px' } as const
const viewBtnSx = {
  minWidth: 0,
  fontSize: '10px',
  fontWeight: 800,
  letterSpacing: '0.08em',
  color: 'primary.main',
  px: 0.5,
} as const

const COMPARISON_KEYS = ['brandRes', 'modelRes', 'packRes', 'upcRes', 'titleRes', 'imageRes'] as const

const LiveOutputRow = memo(function LiveOutputRow({
  row,
  isOdd,
  isDark,
  onOpen,
}: {
  row: LiveOutputRowSummary
  isOdd: boolean
  isDark: boolean
  onOpen: (id: string) => void
}) {
  return (
    <TableRow
      hover
      onClick={() => onOpen(row.id)}
      sx={{
        cursor: 'pointer',
        bgcolor: isOdd
          ? isDark
            ? 'rgba(255,255,255,0.02)'
            : 'rgba(15,23,42,0.025)'
          : 'transparent',
        '&:last-child td': { borderBottom: 0 },
      }}
    >
      <TableCell sx={bodyCellSx}>
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.35 }}>
          <QcVerdictChip verdict={row.verdict} />
          {row.verdict !== 'PASS' && row.reason !== '—' && (
            <Typography
              component="button"
              onClick={(event) => {
                event.stopPropagation()
                onOpen(row.id)
              }}
              sx={{
                display: 'block',
                textAlign: 'left',
                border: 0,
                p: 0,
                m: 0,
                background: 'none',
                cursor: 'pointer',
                fontSize: '10px',
                lineHeight: 1.35,
                color: row.verdict === 'FAIL' ? 'error.main' : 'warning.main',
                textDecoration: 'underline',
                textUnderlineOffset: '2px',
                maxWidth: 220,
              }}
            >
              {row.reason}
            </Typography>
          )}
        </Box>
      </TableCell>
      <TableCell sx={sourceCellSx}>{row.source}</TableCell>
      <TableCell sx={monoCellSx}>{row.sku}</TableCell>
      <TableCell sx={monoCellSx}>{row.asin}</TableCell>
      <TableCell sx={bodyCellSx}>{row.brand}</TableCell>
      {COMPARISON_KEYS.map((key) => (
        <TableCell key={key} sx={bodyCellSx}>
          <LiveOutputYesNoChip value={row[key]} />
        </TableCell>
      ))}
      <TableCell align="right" sx={bodyCellSx} onClick={(e) => e.stopPropagation()}>
        <Button variant="text" onClick={() => onOpen(row.id)} sx={viewBtnSx}>
          View
        </Button>
      </TableCell>
    </TableRow>
  )
})

export function LiveOutputPage() {
  const {
    totalCompletedCount,
    counts,
    total,
    batchCompletedCount,
    status,
    historyReady,
    subscribeLiveRows,
  } = useBatchDemo()
  const { pause, resume, stop, reset } = useBatchActions()
  const { phase, statusMessage } = useErrorEngine()
  const { mode } = useAppTheme()
  const isDark = mode === 'dark'

  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogLoading, setDialogLoading] = useState(false)
  const [viewResult, setViewResult] = useState<QcResult | null>(null)
  const detailReqRef = useRef(0)

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [visibleRows, setVisibleRows] = useState<LiveOutputRowSummary[]>([])
  const [totalItems, setTotalItems] = useState(0)
  const pageReqRef = useRef(0)
  const pageRef = useRef(page)
  const pageSizeRef = useRef(pageSize)

  useEffect(() => {
    pageRef.current = page
    pageSizeRef.current = pageSize
  }, [page, pageSize])

  const comparisonColumns = useMemo(() => liveOutputComparisonColumns(), [])

  // Fetch the active page from SQLite whenever page/pageSize changes or workspace is reset/loaded.
  useEffect(() => {
    if (!historyReady) return
    const reqId = ++pageReqRef.current
    void getLiveOutputPage({ page, pageSize, order: 'desc' }).then((res) => {
      if (reqId !== pageReqRef.current) return
      setVisibleRows(res.items)
      setTotalItems(res.totalItems)
    })
  }, [historyReady, page, pageSize, totalCompletedCount === 0])

  // Keep Page 1 live-streaming with 0 IPC round-trips by prepending coalesced row summaries.
  useEffect(() => {
    return subscribeLiveRows((incoming) => {
      if (incoming.length === 0) return
      setTotalItems((prev) => prev + incoming.length)
      if (pageRef.current !== 1) return
      setVisibleRows((prev) => {
        const newestFirst = [...incoming].reverse()
        const limit = pageSizeRef.current
        if (newestFirst.length >= limit) {
          return newestFirst.slice(0, limit)
        }
        return [...newestFirst, ...prev].slice(0, limit)
      })
    })
  }, [subscribeLiveRows])

  // Sync totalItems if totalCompletedCount changes (e.g. startup load or external reset).
  useEffect(() => {
    setTotalItems(totalCompletedCount)
  }, [totalCompletedCount])

  const isActiveBatch = status === 'running' || status === 'paused'
  const progressCurrent = isActiveBatch ? batchCompletedCount : totalCompletedCount
  const progressTotal = isActiveBatch && total > 0 ? total : totalCompletedCount

  const openDetail = useCallback((id: string) => {
    const reqId = ++detailReqRef.current
    setDialogOpen(true)
    setDialogLoading(true)
    setViewResult(null)
    void getLiveOutputDetail(id).then((detail) => {
      if (reqId !== detailReqRef.current) return
      setViewResult(detail)
      setDialogLoading(false)
    })
  }, [])

  const closeDetail = useCallback(() => {
    detailReqRef.current += 1
    setDialogOpen(false)
    setDialogLoading(false)
    setViewResult(null)
  }, [])

  return (
    <PageFrame
      title="Live output"
      subtitle="Unified results from Sandbox single-runs and Upload batch runs. Click a row for Vendor vs Amazon detail and the verdict reason."
      actions={
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button
            variant="outlined"
            onClick={() => {
              setPage(1)
              void reset()
            }}
            sx={liveOutputControlBtnSx}
          >
            Reset
          </Button>
          <QcControlBar
            status={status}
            allowStart={false}
            onStart={() => {}}
            onPause={() => void pause()}
            onResume={() => void resume()}
            onStop={() => void stop()}
          />
        </Box>
      }
    >
      {statusMessage && phase !== 'idle' && (
        <Alert
          severity={
            phase === 'recovery_failed' ? 'error' : phase === 'recovered' ? 'success' : 'warning'
          }
          sx={{ borderRadius: 0.5, '& .MuiAlert-message': { fontSize: '12px', fontWeight: 600 } }}
        >
          {statusMessage}
        </Alert>
      )}

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: 1.25,
          '@media (max-width: 720px)': {
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          },
        }}
      >
        {(
          [
            ['Passed', counts.pass, 'success.main'],
            ['Failed', counts.fail, 'error.main'],
            ['Manual review', counts.manual, 'warning.main'],
            ['Progress', `${progressCurrent} / ${progressTotal}`, 'text.primary'],
          ] as const
        ).map(([label, value, color]) => (
          <Paper
            key={label}
            sx={{
              p: 1.5,
              borderRadius: 0.5,
              border: '1px solid',
              borderColor: 'divider',
              bgcolor: isDark ? 'rgba(0,0,0,0.2)' : 'background.paper',
            }}
          >
            <Typography
              sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', color: 'text.secondary' }}
            >
              {label.toUpperCase()}
            </Typography>
            <Typography sx={{ fontSize: '26px', fontWeight: 800, lineHeight: 1.15, color, mt: 0.35 }}>
              {value}
            </Typography>
          </Paper>
        ))}
      </Box>

      <Paper
        sx={{
          borderRadius: 0.5,
          border: '1px solid',
          borderColor: 'divider',
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          bgcolor: isDark ? 'rgba(0,0,0,0.12)' : 'background.paper',
        }}
      >
        <Box sx={{ flex: 1, overflow: 'auto' }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell sx={headCellSx}>Verdict</TableCell>
                <TableCell sx={headCellSx}>Source</TableCell>
                <TableCell sx={headCellSx}>SKU</TableCell>
                <TableCell sx={headCellSx}>ASIN</TableCell>
                <TableCell sx={headCellSx}>Brand</TableCell>
                {comparisonColumns.map((col) => (
                  <TableCell key={col.key} sx={headCellSx}>
                    {col.header}
                  </TableCell>
                ))}
                <TableCell sx={headCellSx} align="right">
                  View
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {totalItems === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={TABLE_COLUMN_COUNT}
                    sx={{ fontSize: '12px', color: 'text.secondary', py: 3, px: 1.25 }}
                  >
                    {status === 'running'
                      ? 'QC in progress — waiting for the first result…'
                      : 'Validate and start QC from Upload. Results stream in here row by row.'}
                  </TableCell>
                </TableRow>
              )}
              {visibleRows.map((row, rowIndex) => (
                <LiveOutputRow
                  key={row.id}
                  row={row}
                  isOdd={rowIndex % 2 === 1}
                  isDark={isDark}
                  onOpen={openDetail}
                />
              ))}
            </TableBody>
          </Table>
        </Box>
        <Pagination
          totalItems={totalItems}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageSizeChange={(next) => {
            setPageSize(next)
            setPage(1)
          }}
          boundaryCount={3}
        />
      </Paper>

      <ComparisonDialog
        open={dialogOpen}
        loading={dialogLoading}
        result={viewResult}
        onClose={closeDetail}
      />
    </PageFrame>
  )
}
