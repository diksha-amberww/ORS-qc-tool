import { ipcMain } from 'electron'
import { getDefaultQcLiveOutputDb } from './qcLiveOutputDb.mjs'

export function registerQcLiveOutputIpc() {
  ipcMain.handle('qcLiveOutput:getStats', async () => {
    const db = await getDefaultQcLiveOutputDb()
    return { ok: true, stats: db.getStats() }
  })

  ipcMain.handle('qcLiveOutput:startBatchMeta', async (_event, payload) => {
    try {
      const db = await getDefaultQcLiveOutputDb()
      const stats = db.startNewBatch(payload ?? {})
      return { ok: true, stats }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to start batch meta.' }
    }
  })

  ipcMain.handle('qcLiveOutput:appendRow', async (_event, payload) => {
    try {
      const db = await getDefaultQcLiveOutputDb()
      const { result, metaPatch } = payload ?? {}
      const out = db.appendRow(result, metaPatch)
      return { ok: true, ...out }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to append row.' }
    }
  })

  ipcMain.handle('qcLiveOutput:getPage', async (_event, payload) => {
    const db = await getDefaultQcLiveOutputDb()
    const data = db.getPage(payload ?? {})
    return { ok: true, ...data }
  })

  ipcMain.handle('qcLiveOutput:getDetail', async (_event, payload) => {
    const db = await getDefaultQcLiveOutputDb()
    const id = typeof payload === 'string' ? payload : payload?.id
    const detail = db.getDetail(id)
    return { ok: true, detail }
  })

  ipcMain.handle('qcLiveOutput:getPreviewDetails', async (_event, payload) => {
    const db = await getDefaultQcLiveOutputDb()
    const items = db.getPreviewDetails(payload ?? {})
    return { ok: true, items }
  })

  ipcMain.handle('qcLiveOutput:clear', async () => {
    try {
      const db = await getDefaultQcLiveOutputDb()
      db.clearResults()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to clear Live Output.' }
    }
  })

  ipcMain.handle('qcLogs:appendBatch', async (_event, payload) => {
    try {
      const db = await getDefaultQcLiveOutputDb()
      const entries = Array.isArray(payload?.entries) ? payload.entries : []
      const inserted = db.appendLogs(entries)
      return { ok: true, inserted }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to append logs.' }
    }
  })

  ipcMain.handle('qcLogs:getPage', async (_event, payload) => {
    const db = await getDefaultQcLiveOutputDb()
    const data = db.getLogsPage(payload ?? {})
    return { ok: true, ...data }
  })

  ipcMain.handle('qcLogs:getFiltered', async (_event, payload) => {
    const db = await getDefaultQcLiveOutputDb()
    const items = db.getFilteredLogs(payload ?? {})
    return { ok: true, items }
  })

  ipcMain.handle('qcLogs:clear', async () => {
    try {
      const db = await getDefaultQcLiveOutputDb()
      db.clearLogs()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to clear logs.' }
    }
  })
}
