import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow } from 'electron'
import { registerCredentialsIpc } from './credentialsIpc.mjs'
import { registerErrorEngineIpc } from './errorEngineIpc.mjs'
import { registerVendorSessionIpc } from './vendorSessionIpc.mjs'
import { registerQcExportIpc } from './qcExportIpc.mjs'
import { registerCustomExportIpc } from './export/exportIpc.mjs'
import { registerQcIpc } from './qcIpc.mjs'
import { registerBitrix24Ipc } from './bitrix24Ipc.mjs'

// Place userData in OS temp dir unique to this project to avoid project directory file-watching conflicts and AppData permission locks
app.setPath('userData', path.join(os.tmpdir(), 'grand-qc-tool-electron-data'))

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const preloadPath = path.join(__dirname, 'preload.cjs')

function createWindow() {
  if (!fs.existsSync(preloadPath)) {
    console.error(`[electron] Preload script missing: ${preloadPath}`)
  }

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    show: true,
    backgroundColor: '#1e1e1e',
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  win.once('ready-to-show', () => {
    win.show()
    win.focus()
  })

  win.webContents.on('did-fail-load', (_, errorCode, errorDescription) => {
    console.error(`Failed to load: ${errorCode} - ${errorDescription}`)
  })
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('preload-error', (_preloadEvent, failedPath, error) => {
    console.error(`[electron] Preload failed (${failedPath}):`, error)
  })
})

app.whenReady().then(() => {
  registerCredentialsIpc()
  registerQcIpc()
  registerQcExportIpc()
  registerCustomExportIpc()
  registerErrorEngineIpc()
  registerVendorSessionIpc()
  registerBitrix24Ipc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
