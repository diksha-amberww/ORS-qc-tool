import { ipcMain } from 'electron'
import {
  clearLiveOutputSnapshot,
  loadLiveOutputSnapshot,
  saveLiveOutputSnapshot,
} from './qcLiveOutputStore.mjs'

export function registerQcLiveOutputIpc() {
  ipcMain.handle('qcLiveOutput:get', async () => {
    const snapshot = await loadLiveOutputSnapshot()
    return { ok: true, snapshot }
  })

  ipcMain.handle('qcLiveOutput:save', async (_event, payload) => {
    try {
      await saveLiveOutputSnapshot(payload ?? {})
      return { ok: true }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save Live Output.'
      return { ok: false, error: message }
    }
  })

  ipcMain.handle('qcLiveOutput:clear', async () => clearLiveOutputSnapshot())
}
