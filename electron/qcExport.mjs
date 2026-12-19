import ExcelJS from 'exceljs'
import { buildOrsNascoExportValues, ORS_NASCO_EXPORT_HEADERS } from './export/orsNascoExport.mjs'

export const QC_EXPORT_XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const MISSING_MARKERS = new Set(['—', '-', 'n/a', 'na', 'null', 'undefined'])

function isMissingValue(value) {
  const trimmed = (value ?? '').trim()
  if (!trimmed) return true
  return MISSING_MARKERS.has(trimmed.toLowerCase())
}

export function isQcExportException(result) {
  if (result.identity?.some((field) => isMissingValue(field.value))) return true
  return (result.comparisons ?? []).some(
    (field) => isMissingValue(field.sourceValue) || isMissingValue(field.targetValue),
  )
}

export function filterQcResultsForExport(results, filter) {
  if (filter === 'all') return results
  if (filter === 'pass') return results.filter((r) => r.verdict === 'PASS')
  if (filter === 'fail') return results.filter((r) => r.verdict === 'FAIL')
  if (filter === 'manual') return results.filter((r) => r.verdict === 'MANUAL_REVIEW')
  return results.filter((r) => isQcExportException(r))
}

function escapeCsv(value) {
  const str = String(value ?? '')
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`
  return str
}

function rowToCsvLine(result) {
  return buildOrsNascoExportValues(result).map((value) => escapeCsv(value)).join(',')
}

const CSV_HEADER = ORS_NASCO_EXPORT_HEADERS.map((header) => escapeCsv(header)).join(',')

export function buildExportCsv(results) {
  if (!results.length) return `${CSV_HEADER}\n`
  return [CSV_HEADER, ...results.map(rowToCsvLine)].join('\n')
}

export async function buildExportXlsxBuffer(results) {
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

  return Buffer.from(await workbook.xlsx.writeBuffer())
}

export function buildExportFileName({ scope, format, filter, rowCount }) {
  const stamp = new Date().toISOString().slice(0, 10)
  const scopeLabel = scope === 'partial' ? 'Partial' : 'Full'
  const filterLabel = filter === 'all' ? 'all' : filter
  const ext = format === 'csv' ? 'csv' : 'xlsx'
  return `QC_${scopeLabel}_${stamp}_${filterLabel}_${rowCount}rows.${ext}`
}

export async function runQcExportPipeline(request) {
  const scope = request?.scope
  const format = request?.format
  const filter = request?.filter ?? 'all'
  const results = Array.isArray(request?.results) ? request.results : []
  const batchTotal = typeof request?.batchTotal === 'number' ? request.batchTotal : 0

  if (scope !== 'partial' && scope !== 'full') {
    return { ok: false, error: 'Invalid export scope.' }
  }
  if (format !== 'csv' && format !== 'xlsx') {
    return { ok: false, error: 'Invalid export format.' }
  }
  if (scope === 'partial' && results.length === 0) {
    return { ok: false, error: 'No finished QC rows to export yet.' }
  }
  if (scope === 'full') {
    if (batchTotal <= 0) {
      return { ok: false, error: 'Batch total is missing. Run QC from Upload first.' }
    }
    if (results.length < batchTotal) {
      return {
        ok: false,
        error: `Full export unlocks when the batch finishes (${results.length}/${batchTotal} complete).`,
      }
    }
  }

  const filteredRows = filterQcResultsForExport(results, filter)
  if (filteredRows.length === 0) {
    return { ok: false, error: 'No rows match the current verdict filter.' }
  }

  const fileName = buildExportFileName({
    scope,
    format,
    filter,
    rowCount: filteredRows.length,
  })

  if (format === 'csv') {
    return {
      ok: true,
      fileName,
      content: buildExportCsv(filteredRows),
      mime: 'text/csv;charset=utf-8',
      encoding: 'utf8',
      rowCount: filteredRows.length,
      format,
      scope,
    }
  }

  return {
    ok: true,
    fileName,
    content: await buildExportXlsxBuffer(filteredRows),
    mime: QC_EXPORT_XLSX_MIME,
    encoding: 'binary',
    rowCount: filteredRows.length,
    format,
    scope,
  }
}
