import { BrowserWindow, dialog, ipcMain } from 'electron'
import { generateCustomExcelBuffer, streamCustomExcelToFile } from './generateCustomExcel.mjs'
import { getDefaultQcLiveOutputDb } from '../qcLiveOutputDb.mjs'

export function registerCustomExportIpc() {
  ipcMain.handle('export:generateCustomExcel', async (event, request) => {
    const hasInlineResults = Array.isArray(request?.results) && request.results.length > 0

    if (!hasInlineResults) {
      const filter = request?.filter ?? 'all'
      const columnKeys = Array.isArray(request?.columnKeys) ? request.columnKeys : []
      const includeSummarySheet = Boolean(request?.includeSummarySheet)
      const summary = request?.summary ?? null

      if (columnKeys.length === 0) {
        return { ok: false, error: 'Select at least one column to export.' }
      }

      const db = await getDefaultQcLiveOutputDb()
      const stats = db.getStats()
      if (stats.totalCount === 0) {
        return { ok: false, error: 'No QC results to export.' }
      }
      const rowCount = stats.counts[filter] ?? stats.totalCount
      if (rowCount === 0) {
        return { ok: false, error: 'No rows match the current verdict filter.' }
      }

      const stamp = new Date().toISOString().slice(0, 10)
      const defaultFileName = `QC_Custom_${stamp}_${rowCount}rows.xlsx`
      const win = BrowserWindow.fromWebContents(event.sender)
      const { canceled, filePath } = await dialog.showSaveDialog(win ?? undefined, {
        title: 'Save custom QC export',
        defaultPath: defaultFileName,
        filters: [{ name: 'Excel', extensions: ['xlsx'] }],
      })

      if (canceled || !filePath) {
        return { ok: false, error: 'Export cancelled.' }
      }

      try {
        const res = await streamCustomExcelToFile({
          filePath,
          filter,
          columnKeys,
          includeSummarySheet,
          summary,
          db,
        })
        if (!res.ok) return res
        return {
          ok: true,
          filePath,
          fileName: defaultFileName,
          rowCount: res.rowCount,
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not write custom Excel file.'
        return { ok: false, error: message }
      }
    }

    const pipeline = await generateCustomExcelBuffer(request)
    if (!pipeline.ok) {
      return { ok: false, error: pipeline.error }
    }

    const base64 = Buffer.from(pipeline.buffer).toString('base64')
    return {
      ok: true,
      fileName: pipeline.fileName,
      rowCount: pipeline.rowCount,
      base64,
      mime: pipeline.mime,
    }
  })
}
