import fs from 'node:fs/promises'
import { BrowserWindow, dialog, ipcMain } from 'electron'
import {
  buildExportFileName,
  runQcExportPipeline,
  streamExportCsvToFile,
  streamExportXlsxToFile,
} from './qcExport.mjs'
import { getDefaultQcLiveOutputDb } from './qcLiveOutputDb.mjs'

export function registerQcExportIpc() {
  ipcMain.handle('qc:exportBatch', async (event, request) => {
    const hasInlineResults = Array.isArray(request?.results) && request.results.length > 0
    const win = BrowserWindow.fromWebContents(event.sender)

    if (!hasInlineResults) {
      const scope = request?.scope
      const format = request?.format
      const filter = request?.filter ?? 'all'
      const batchTotal = typeof request?.batchTotal === 'number' ? request.batchTotal : 0

      if (scope !== 'partial' && scope !== 'full') {
        return { ok: false, error: 'Invalid export scope.' }
      }
      if (format !== 'csv' && format !== 'xlsx') {
        return { ok: false, error: 'Invalid export format.' }
      }

      const db = await getDefaultQcLiveOutputDb()
      const stats = db.getStats()
      if (scope === 'partial' && stats.totalCount === 0) {
        return { ok: false, error: 'No finished QC rows to export yet.' }
      }
      if (scope === 'full') {
        if (batchTotal <= 0) {
          return { ok: false, error: 'Batch total is missing. Run QC from Upload first.' }
        }
        if (stats.totalCount < batchTotal) {
          return {
            ok: false,
            error: `Full export unlocks when the batch finishes (${stats.totalCount}/${batchTotal} complete).`,
          }
        }
      }

      const rowCount = stats.counts[filter] ?? stats.totalCount
      if (rowCount === 0) {
        return { ok: false, error: 'No rows match the current verdict filter.' }
      }

      const fileName = buildExportFileName({ scope, format, filter, rowCount })
      const filters =
        format === 'csv'
          ? [{ name: 'CSV', extensions: ['csv'] }]
          : [{ name: 'Excel', extensions: ['xlsx'] }]

      const { canceled, filePath } = await dialog.showSaveDialog(win ?? undefined, {
        title: 'Save QC export',
        defaultPath: fileName,
        filters,
      })

      if (canceled || !filePath) {
        return { ok: false, error: 'Export cancelled.' }
      }

      try {
        const chunks = db.iterateDetails({ filter, batchSize: 500 })
        const written =
          format === 'csv'
            ? await streamExportCsvToFile(filePath, chunks)
            : await streamExportXlsxToFile(filePath, chunks)

        return {
          ok: true,
          filePath,
          fileName,
          rowCount: written,
          format,
          scope,
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not write export file.'
        return { ok: false, error: message }
      }
    }

    const pipeline = await runQcExportPipeline(request)
    if (!pipeline.ok) {
      return { ok: false, error: pipeline.error }
    }

    const filters =
      pipeline.format === 'csv'
        ? [{ name: 'CSV', extensions: ['csv'] }]
        : [{ name: 'Excel', extensions: ['xlsx'] }]

    const { canceled, filePath } = await dialog.showSaveDialog(win ?? undefined, {
      title: 'Save QC export',
      defaultPath: pipeline.fileName,
      filters,
    })

    if (canceled || !filePath) {
      return { ok: false, error: 'Export cancelled.' }
    }

    try {
      if (pipeline.encoding === 'utf8') {
        await fs.writeFile(filePath, pipeline.content, 'utf8')
      } else {
        await fs.writeFile(filePath, pipeline.content)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not write export file.'
      return { ok: false, error: message }
    }

    return {
      ok: true,
      filePath,
      fileName: pipeline.fileName,
      rowCount: pipeline.rowCount,
      format: pipeline.format,
      scope: pipeline.scope,
    }
  })
}
