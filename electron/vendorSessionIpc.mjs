import { ipcMain } from 'electron'

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function registerVendorSessionIpc() {
  ipcMain.handle('vendorSession:login', async (_event, payload) => {
    if (payload?.vendorLoginRequired === false) {
      return { ok: true, skipped: true }
    }
    await delay(90)
    return { ok: true }
  })
}
