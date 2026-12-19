import ExcelJS from 'exceljs'
import type { QcResult } from '../types/qc'
import { buildOrsNascoExportValues, ORS_NASCO_EXPORT_HEADERS } from './orsNascoExport'

export const QC_EXPORT_XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export type ExportVerdictFilter = 'all' | 'pass' | 'fail' | 'manual' | 'exceptions'

export type ExportVerdictCounts = {
  all: number
  pass: number
  fail: number
  manual: number
  exceptions: number
}

function escapeCsv(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

const MISSING_MARKERS = new Set(['—', '-', 'n/a', 'na', 'null', 'undefined'])

function isMissingValue(value: string | undefined): boolean {
  const trimmed = (value ?? '').trim()
  if (!trimmed) return true
  return MISSING_MARKERS.has(trimmed.toLowerCase())
}

/** Rows with missing scrape/compare fields (data gaps), distinct from verdict-based manual review. */
export function isQcExportException(result: QcResult): boolean {
  if (result.identity.some((field) => isMissingValue(field.value))) return true
  return result.comparisons.some(
    (field) => isMissingValue(field.sourceValue) || isMissingValue(field.targetValue),
  )
}

export function countExportVerdicts(results: QcResult[]): ExportVerdictCounts {
  let pass = 0
  let fail = 0
  let manual = 0
  let exceptions = 0
  for (const row of results) {
    if (row.verdict === 'PASS') pass++
    else if (row.verdict === 'FAIL') fail++
    else if (row.verdict === 'MANUAL_REVIEW') manual++
    if (isQcExportException(row)) exceptions++
  }
  return { all: results.length, pass, fail, manual, exceptions }
}

export function filterQcResultsForExport(
  results: QcResult[],
  filter: ExportVerdictFilter,
): QcResult[] {
  if (filter === 'all') return results
  if (filter === 'pass') return results.filter((r) => r.verdict === 'PASS')
  if (filter === 'fail') return results.filter((r) => r.verdict === 'FAIL')
  if (filter === 'manual') return results.filter((r) => r.verdict === 'MANUAL_REVIEW')
  return results.filter((r) => isQcExportException(r))
}

function rowToCsvLine(result: QcResult): string {
  return buildOrsNascoExportValues(result).map((value) => escapeCsv(value)).join(',')
}

const CSV_HEADER = ORS_NASCO_EXPORT_HEADERS.map((header) => escapeCsv(header)).join(',')

export function buildExportCsv(results: QcResult[]): string {
  if (results.length === 0) return `${CSV_HEADER}\n`
  return [CSV_HEADER, ...results.map(rowToCsvLine)].join('\n')
}

export function buildPartialExportCsv(completed: QcResult[]): string {
  return buildExportCsv(completed)
}

export function buildFullExportCsv(completed: QcResult[], total: number): string | null {
  if (total <= 0 || completed.length < total) return null
  return buildPartialExportCsv(completed)
}

export async function buildExportXlsxBuffer(results: QcResult[]): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('QC Export', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })

  const headerRow = sheet.addRow([...ORS_NASCO_EXPORT_HEADERS])
  headerRow.eachCell((cell) => {
    cell.font = { bold: true }
  })

  for (const result of results) {
    sheet.addRow(buildOrsNascoExportValues(result))
  }

  return (await workbook.xlsx.writeBuffer()) as ArrayBuffer
}

export function downloadExportFile(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function downloadExportBuffer(filename: string, buffer: ArrayBuffer, mime: string) {
  const blob = new Blob([buffer], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
