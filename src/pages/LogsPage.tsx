import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Box,
  Button,
  Chip,
  IconButton,
  Paper,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined'
import { PageFrame } from '../components/layout/PageFrame'
import { Pagination, getPageItemRange, DEFAULT_PAGE_SIZE_OPTIONS } from '../components/pagination'
import { useToast } from '../components/toast'
import { useLogs } from '../context/LogsContext'
import { useBatchDemo } from '../context/BatchDemoContext'
import { useAppTheme } from '../theme'
import { isElectronDesktop } from '../utils/electronBridge'
import { getLogCategoryTone } from '../utils/logCategoryStyles'
import { fontFamilyMono } from '../theme/typography'
import type { QcLogEntry } from '../types/log'

const PAGE_SIZE_OPTIONS = [...DEFAULT_PAGE_SIZE_OPTIONS]
const DEFAULT_PAGE_SIZE = 50
const COPY_SUCCESS_RESET_MS = 2000

function formatTimestamp(at: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: '2-digit',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      fractionalSecondDigits: 3,
      hour12: false,
    }).format(new Date(at))
  } catch {
    const d = new Date(at)
    return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}.${String(d.getMilliseconds()).padStart(3, '0')}`
  }
}

function formatLogEntryForCopy(entry: QcLogEntry): string {
  const ts = formatTimestamp(entry.at)
  const meta = [entry.batchLabel, entry.detail].filter(Boolean).join(' · ')
  if (meta) {
    return `[${ts}] [${entry.category}] ${entry.message} — ${meta}`
  }
  return `[${ts}] [${entry.category}] ${entry.message}`
}

function buildFilteredLogsClipboardText(entries: QcLogEntry[]): string {
  return entries.map(formatLogEntryForCopy).join('\n')
}

const CategoryChip = memo(function CategoryChip({
  category,
  selected,
  onToggle,
  count,
}: {
  category: string
  selected: boolean
  onToggle: (category: string) => void
  count?: number
}) {
  const { mode } = useAppTheme()
  const tone = getLogCategoryTone(category, mode === 'dark')
  const glow =
    mode === 'dark'
      ? `0 0 0 1px ${tone.activeBorder}, 0 0 12px ${tone.activeBg}55`
      : `0 0 0 1px ${tone.activeBorder}33, 0 1px 2px rgba(24,24,27,0.12)`

  const activeSx = {
    borderColor: `${tone.activeBorder} !important`,
    color: `${tone.activeText} !important`,
    bgcolor: `${tone.activeBg} !important`,
    backgroundColor: `${tone.activeBg} !important`,
    boxShadow: glow,
  } as const

  return (
    <Chip
      size="small"
      label={count != null ? `${category} (${count})` : category}
      onClick={() => onToggle(category)}
      variant="outlined"
      sx={{
        height: 24,
        fontSize: '10px',
        fontWeight: 700,
        borderRadius: 0.5,
        cursor: 'pointer',
        letterSpacing: '0.02em',
        border: '1px solid',
        borderColor: selected ? tone.activeBorder : tone.idleBorder,
        color: selected ? tone.activeText : tone.idleText,
        bgcolor: selected ? tone.activeBg : tone.idleBg,
        backgroundImage: 'none',
        boxShadow: selected ? glow : 'none',
        transition: 'background-color 80ms ease, border-color 80ms ease, color 80ms ease, box-shadow 80ms ease',
        '& .MuiChip-label': { px: 1 },
        '&&:hover, &&:focus, &&:active, &&.Mui-focusVisible, &&.MuiChip-clickable:hover, &&.MuiChip-clickable:focus, &&.MuiChip-clickable:active':
          activeSx,
        ...(selected ? { '&&': activeSx } : null),
      }}
    />
  )
})

const TerminalLogLine = memo(function TerminalLogLine({
  entry,
  isDark,
}: {
  entry: QcLogEntry
  isDark: boolean
}) {
  const tone = getLogCategoryTone(String(entry.category), isDark)
  const meta = [entry.batchLabel, entry.detail].filter(Boolean).join(' · ')
  const ts = formatTimestamp(entry.at)
  const iso = new Date(entry.at).toISOString()

  return (
    <Box
      component="div"
      sx={{
        px: 1.5,
        py: '2px',
        fontFamily: fontFamilyMono,
        fontSize: '12px',
        lineHeight: 1.6,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        userSelect: 'text',
        cursor: 'text',
        '&:hover': {
          bgcolor: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(15, 23, 42, 0.04)',
        },
      }}
    >
      <Box component="span" title={iso} sx={{ color: isDark ? '#71717a' : '#64748b' }}>
        [{ts}]
      </Box>{' '}
      <Box component="span" sx={{ color: tone.text, fontWeight: 700 }}>
        [{entry.category}]
      </Box>{' '}
      <Box component="span" sx={{ color: isDark ? '#e4e4e7' : '#18181b' }}>
        {entry.message}
      </Box>
      {meta && (
        <>
          <Box component="span" sx={{ color: isDark ? '#52525b' : '#94a3b8' }}>
            {' — '}
          </Box>
          <Box component="span" sx={{ color: isDark ? '#a1a1aa' : '#52525b' }}>
            {meta}
          </Box>
        </>
      )}
    </Box>
  )
})

function hasElectronLogsBridge(): boolean {
  return isElectronDesktop() && Boolean(window.electronAPI?.qcLogs)
}

export function LogsPage() {
  const { logs, categories, logsVersion, clearLogs } = useLogs()
  const { status } = useBatchDemo()
  const { showToast } = useToast()
  const { mode } = useAppTheme()
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  /** `null` = ALL (no category filter). Single-select only. */
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [autoScroll, setAutoScroll] = useState(false)
  const [copySucceeded, setCopySucceeded] = useState(false)

  const [dbPageItems, setDbPageItems] = useState<QcLogEntry[]>([])
  const [dbTotalFiltered, setDbTotalFiltered] = useState(0)
  const [dbTotalAll, setDbTotalAll] = useState(0)
  const [dbCategoryCounts, setDbCategoryCounts] = useState<Record<string, number>>({})
  const [dbCategories, setDbCategories] = useState<string[]>([])

  const listRef = useRef<HTMLDivElement | null>(null)
  const prevTotalRef = useRef(0)
  const copyResetTimerRef = useRef<number | null>(null)
  const reqRef = useRef(0)
  const isElectron = hasElectronLogsBridge()

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search), 150)
    return () => window.clearTimeout(id)
  }, [search])

  useEffect(() => {
    if (!isElectron) return
    const reqId = ++reqRef.current
    void window.electronAPI!.qcLogs!
      .getPage({
        page,
        pageSize,
        category: selectedCategory,
        search: debouncedSearch,
      })
      .then((res) => {
        if (reqId !== reqRef.current) return
        setDbPageItems(res.items)
        setDbTotalFiltered(res.totalItems)
        setDbTotalAll(res.totalAll)
        setDbCategoryCounts(res.categoryCounts)
        setDbCategories(res.categories)
      })
  }, [isElectron, page, pageSize, selectedCategory, debouncedSearch, logsVersion])

  // Browser-only fallback calculations
  const browserCategoryCounts = useMemo(() => {
    if (isElectron) return new Map<string, number>()
    const map = new Map<string, number>()
    for (const entry of logs) {
      const key = String(entry.category)
      map.set(key, (map.get(key) ?? 0) + 1)
    }
    return map
  }, [isElectron, logs])

  const browserFiltered = useMemo(() => {
    if (isElectron) return []
    const q = debouncedSearch.trim().toLowerCase()
    if (!q && !selectedCategory) return logs
    return logs.filter((entry) => {
      if (selectedCategory && String(entry.category) !== selectedCategory) return false
      if (!q) return true
      const hay = `${entry.category} ${entry.message} ${entry.detail ?? ''} ${entry.batchLabel ?? ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [isElectron, logs, debouncedSearch, selectedCategory])

  const totalAll = isElectron ? dbTotalAll : logs.length
  const totalFiltered = isElectron ? dbTotalFiltered : browserFiltered.length

  const visibleRows = useMemo(() => {
    if (isElectron) return dbPageItems
    const { start, end } = getPageItemRange(page, pageSize, browserFiltered.length)
    return browserFiltered.slice(start, end)
  }, [isElectron, dbPageItems, browserFiltered, page, pageSize])

  const selectCategory = useCallback((category: string) => {
    setSelectedCategory((prev) => (prev === category ? null : category))
    setPage(1)
  }, [])

  const handleClear = useCallback(() => {
    clearLogs()
    setPage(1)
    setSearch('')
    setDebouncedSearch('')
    setSelectedCategory(null)
    setDbPageItems([])
    setDbTotalFiltered(0)
    setDbTotalAll(0)
    setDbCategoryCounts({})
    showToast('Logs cleared', 'info')
  }, [clearLogs, showToast])

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current != null) {
        window.clearTimeout(copyResetTimerRef.current)
      }
    }
  }, [])

  const handleCopyFiltered = useCallback(async () => {
    if (totalFiltered === 0) {
      showToast('No logs to copy for the current filter', 'info')
      return
    }
    let entriesToCopy = browserFiltered
    if (isElectron) {
      const res = await window.electronAPI!.qcLogs!.getFiltered({
        category: selectedCategory,
        search: debouncedSearch,
        limit: 20000,
      })
      entriesToCopy = res.items
    }
    const text = buildFilteredLogsClipboardText(entriesToCopy)
    try {
      await navigator.clipboard.writeText(text)
      setCopySucceeded(true)
      if (copyResetTimerRef.current != null) {
        window.clearTimeout(copyResetTimerRef.current)
      }
      copyResetTimerRef.current = window.setTimeout(() => {
        setCopySucceeded(false)
        copyResetTimerRef.current = null
      }, COPY_SUCCESS_RESET_MS)
    } catch {
      setCopySucceeded(false)
      showToast('Could not copy logs to clipboard', 'error')
    }
  }, [totalFiltered, browserFiltered, isElectron, selectedCategory, debouncedSearch, showToast])

  const scrollListToBottom = useCallback(() => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (!listRef.current) return
        listRef.current.scrollTop = listRef.current.scrollHeight
      })
    })
  }, [])

  const toggleAutoScroll = useCallback(() => {
    setAutoScroll((prev) => {
      const next = !prev
      if (next) {
        const lastPage = Math.max(1, Math.ceil(totalFiltered / pageSize) || 1)
        setPage(lastPage)
        scrollListToBottom()
      }
      return next
    })
  }, [totalFiltered, pageSize, scrollListToBottom])

  useEffect(() => {
    const grew = totalAll > prevTotalRef.current
    prevTotalRef.current = totalAll
    if (!autoScroll || !grew) return
    const lastPage = Math.max(1, Math.ceil(totalFiltered / pageSize) || 1)
    setPage(lastPage)
  }, [totalAll, totalFiltered, autoScroll, pageSize])

  useEffect(() => {
    if (!autoScroll) return
    scrollListToBottom()
  }, [autoScroll, page, pageSize, totalFiltered, totalAll, scrollListToBottom])

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(totalFiltered / pageSize) || 1)
    if (page > maxPage) setPage(maxPage)
  }, [totalFiltered, pageSize, page])

  const filterCategories = useMemo(() => {
    if (isElectron) {
      const source = dbCategories.length > 0 ? dbCategories : categories
      return source.filter((c) => (dbCategoryCounts[c] ?? 0) > 0 || LOG_ALWAYS_SHOW.has(c))
    }
    return categories.filter((c) => (browserCategoryCounts.get(c) ?? 0) > 0 || LOG_ALWAYS_SHOW.has(c))
  }, [isElectron, dbCategories, dbCategoryCounts, categories, browserCategoryCounts])

  return (
    <PageFrame
      title="Logs"
      subtitle="Color-coded tool events with search, filters, and container-only auto-scroll."
      actions={
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Tooltip title={copySucceeded ? 'Copied' : 'Copy logs matching current search and filter'}>
            <span>
              <IconButton
                size="small"
                onClick={() => void handleCopyFiltered()}
                disabled={totalFiltered === 0}
                aria-label={copySucceeded ? 'Logs copied to clipboard' : 'Copy filtered logs'}
                sx={{
                  width: 32,
                  height: 32,
                  borderRadius: 0.5,
                  border: '1px solid',
                  borderColor: copySucceeded ? 'success.main' : 'divider',
                  color: copySucceeded ? 'success.main' : 'text.secondary',
                  bgcolor: copySucceeded
                    ? (theme) =>
                        theme.palette.mode === 'dark'
                          ? 'rgba(34, 197, 94, 0.16)'
                          : 'rgba(34, 197, 94, 0.14)'
                    : 'transparent',
                  transition:
                    'color 160ms ease, border-color 160ms ease, background-color 160ms ease',
                  '&:hover': {
                    color: copySucceeded ? 'success.main' : 'text.primary',
                    bgcolor: copySucceeded
                      ? (theme) =>
                          theme.palette.mode === 'dark'
                            ? 'rgba(34, 197, 94, 0.22)'
                            : 'rgba(34, 197, 94, 0.2)'
                      : 'action.hover',
                  },
                }}
              >
                {copySucceeded ? (
                  <CheckRoundedIcon sx={{ fontSize: 18 }} />
                ) : (
                  <ContentCopyOutlinedIcon sx={{ fontSize: 16 }} />
                )}
              </IconButton>
            </span>
          </Tooltip>
          <Button
            variant="outlined"
            color="inherit"
            startIcon={<DeleteOutlineOutlinedIcon sx={{ fontSize: 16 }} />}
            onClick={handleClear}
            disabled={totalAll === 0}
            sx={{ height: 32, fontSize: '12px', borderRadius: 0.5 }}
          >
            Clear Logs
          </Button>
        </Box>
      }
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, flex: 1, minHeight: 0 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
          <TextField
            size="small"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search logs…"
            sx={{
              minWidth: { xs: '100%', sm: 240 },
              flex: 1,
              maxWidth: 420,
              '& .MuiInputBase-root': { height: 32, fontSize: '12px', borderRadius: 0.5 },
            }}
          />
          <Typography sx={{ fontSize: '11px', color: 'text.secondary', fontFamily: fontFamilyMono }}>
            {totalFiltered}/{totalAll}
            {status === 'running' ? ' · live' : ''}
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          {(() => {
            const allSelected = selectedCategory == null
            const isDark = mode === 'dark'
            const activeAll = {
              borderColor: '#3b82f6 !important',
              color: '#ffffff !important',
              bgcolor: '#2563eb !important',
              backgroundColor: '#2563eb !important',
              boxShadow: isDark
                ? '0 0 0 1px #3b82f6, 0 0 12px rgba(37,99,235,0.35)'
                : '0 0 0 1px rgba(37,99,235,0.25), 0 1px 2px rgba(24,24,27,0.12)',
            } as const
            return (
              <Chip
                size="small"
                label="ALL"
                onClick={() => {
                  setSelectedCategory(null)
                  setPage(1)
                }}
                variant="outlined"
                sx={{
                  height: 24,
                  fontSize: '10px',
                  fontWeight: 700,
                  borderRadius: 0.5,
                  cursor: 'pointer',
                  letterSpacing: '0.02em',
                  border: '1px solid',
                  borderColor: allSelected ? '#3b82f6' : isDark ? '#3f3f46' : '#d4d4d8',
                  color: allSelected ? '#ffffff' : isDark ? '#e4e4e7' : '#3f3f46',
                  bgcolor: allSelected ? '#2563eb' : 'transparent',
                  backgroundImage: 'none',
                  boxShadow: allSelected ? activeAll.boxShadow : 'none',
                  transition:
                    'background-color 80ms ease, border-color 80ms ease, color 80ms ease, box-shadow 80ms ease',
                  '& .MuiChip-label': { px: 1 },
                  '&&:hover, &&:focus, &&:active, &&.Mui-focusVisible, &&.MuiChip-clickable:hover, &&.MuiChip-clickable:focus, &&.MuiChip-clickable:active':
                    activeAll,
                  ...(allSelected ? { '&&': activeAll } : null),
                }}
              />
            )
          })()}
          {filterCategories.map((category) => (
            <CategoryChip
              key={category}
              category={category}
              count={
                isElectron
                  ? dbCategoryCounts[category] ?? 0
                  : browserCategoryCounts.get(category) ?? 0
              }
              selected={selectedCategory === category}
              onToggle={selectCategory}
            />
          ))}
        </Box>

        <Paper
          sx={{
            borderRadius: 0.5,
            border: '1px solid',
            borderColor: 'divider',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            flex: 1,
            minHeight: 280,
          }}
        >
          <Box
            role="switch"
            aria-checked={autoScroll}
            aria-label="Auto-scroll log list"
            onClick={toggleAutoScroll}
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              px: 1.5,
              py: 0.7,
              borderBottom: '1px solid',
              borderColor: autoScroll ? 'success.main' : 'divider',
              bgcolor: autoScroll
                ? mode === 'dark'
                  ? 'rgba(34, 197, 94, 0.12)'
                  : 'rgba(34, 197, 94, 0.14)'
                : mode === 'dark'
                  ? '#111114'
                  : '#f1f5f9',
              cursor: 'pointer',
              userSelect: 'none',
              transition: 'background-color 120ms ease, border-color 120ms ease',
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography
                sx={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  fontFamily: fontFamilyMono,
                  letterSpacing: '0.05em',
                  color: autoScroll ? 'success.main' : 'text.secondary',
                }}
              >
                &gt;_ TERMINAL
              </Typography>
              {status === 'running' && (
                <Typography
                  sx={{
                    fontSize: '10px',
                    fontWeight: 700,
                    fontFamily: fontFamilyMono,
                    color: 'success.main',
                  }}
                >
                  ● LIVE
                </Typography>
              )}
            </Box>
            <Typography
              sx={{
                fontSize: '10px',
                fontWeight: 700,
                fontFamily: fontFamilyMono,
                letterSpacing: '0.04em',
                color: autoScroll ? 'success.main' : 'text.secondary',
              }}
            >
              AUTO-SCROLL {autoScroll ? 'ON' : 'OFF'}
            </Typography>
          </Box>

          <Box
            ref={listRef}
            sx={{
              flex: 1,
              overflow: 'auto',
              minHeight: 0,
              py: 1,
              bgcolor: mode === 'dark' ? '#09090b' : '#f8fafc',
              userSelect: 'text',
              cursor: 'text',
              '& ::selection': {
                bgcolor: mode === 'dark' ? 'rgba(59, 130, 246, 0.35)' : 'rgba(37, 99, 235, 0.22)',
              },
            }}
          >
            {totalFiltered === 0 ? (
              <Typography
                sx={{
                  fontSize: '12px',
                  fontFamily: fontFamilyMono,
                  color: 'text.secondary',
                  px: 1.5,
                  py: 1,
                }}
              >
                {totalAll === 0
                  ? '// No log entries yet. Start QC from Live Output to stream tool events here.'
                  : '// No logs match the current search or category filters.'}
              </Typography>
            ) : (
              visibleRows.map((entry) => (
                <TerminalLogLine key={entry.id} entry={entry} isDark={mode === 'dark'} />
              ))
            )}
          </Box>

          <Pagination
            totalItems={totalFiltered}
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
      </Box>
    </PageFrame>
  )
}

/** Always offer core filters even before the first matching event. */
const LOG_ALWAYS_SHOW = new Set([
  'SYSTEM',
  'SCRAPING',
  'AI',
  'QC',
  'LOGIN',
  'LOGIN SUCCESSFUL',
  'SESSION EXPIRED',
  'ERROR',
])
