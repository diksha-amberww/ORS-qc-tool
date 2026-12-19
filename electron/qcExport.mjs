import fs from 'node:fs'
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

/**
 * Stream-write CSV rows directly to disk with backpressure handling.
 * @param {string} filePath
 * @param {Iterable<unknown[]>} chunkIterable
 * @returns {Promise<number>} total rows written
 */
export async function streamExportCsvToFile(filePath, chunkIterable) {
  const stream = fs.createWriteStream(filePath, { encoding: 'utf8' })
  let streamError = null
  const onError = (err) => {
    streamError = err
  }
  stream.on('error', onError)

  const writeChunk = (text) =>
    new Promise((resolve, reject) => {
      if (streamError) {
        reject(streamError)
        return
      }
      const ok = stream.write(text, (err) => {
        if (err) reject(err)
      })
      if (ok) {
        resolve()
      } else {
        const onDrain = () => {
          stream.off('error', onWriteErr)
          resolve()
        }
        const onWriteErr = (err) => {
          stream.off('drain', onDrain)
          reject(err)
        }
        stream.once('drain', onDrain)
        stream.once('error', onWriteErr)
      }
    })

  let rowCount = 0
  try {
    await writeChunk(`${CSV_HEADER}\n`)
    for (const chunk of chunkIterable) {
      if (!chunk.length) continue
      const lines = new Array(chunk.length)
      for (let i = 0; i < chunk.length; i++) {
        lines[i] = rowToCsvLine(chunk[i])
      }
      rowCount += chunk.length
      await writeChunk(`${lines.join('\n')}\n`)
    }
    await new Promise((resolve, reject) => {
      stream.end((err) => (err ? reject(err) : resolve()))
    })
    return rowCount
  } catch (err) {
    stream.destroy()
    throw err
  } finally {
    stream.off('error', onError)
  }
}

/**
 * Stream-write XLSX rows directly to disk via ExcelJS WorkbookWriter.
 * @param {string} filePath
 * @param {Iterable<unknown[]>} chunkIterable
 * @returns {Promise<number>} total rows written
 */
export async function streamExportXlsxToFile(filePath, chunkIterable) {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    filename: filePath,
    useStyles: true,
    useSharedStrings: false,
  })
  const sheet = workbook.addWorksheet('QC Export', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })

  const headerRow = sheet.addRow([...ORS_NASCO_EXPORT_HEADERS])
  headerRow.eachCell((cell) => {
    cell.font = { bold: true }
  })
  headerRow.commit()

  let rowCount = 0
  for (const chunk of chunkIterable) {
    for (const result of chunk) {
      const row = sheet.addRow(buildOrsNascoExportValues(result))
      row.commit()
      rowCount += 1
    }
  }

  await sheet.commit()
  await workbook.commit()
  return rowCount
}
