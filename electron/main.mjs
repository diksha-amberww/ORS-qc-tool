import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow } from 'electron'
import { registerCredentialsIpc } from './credentialsIpc.mjs'
import { registerQcLiveOutputIpc } from './qcLiveOutputIpc.mjs'
import { closeDefaultQcLiveOutputDb } from './qcLiveOutputDb.mjs'
import { registerErrorEngineIpc } from './errorEngineIpc.mjs'
import { registerVendorSessionIpc } from './vendorSessionIpc.mjs'
import { registerQcExportIpc } from './qcExportIpc.mjs'
import { registerCustomExportIpc } from './export/exportIpc.mjs'
import { registerQcIpc } from './qcIpc.mjs'
import { registerBitrix24Ipc } from './bitrix24Ipc.mjs'
import { registerBrandAliasIpc } from './brandAliasIpc.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const preloadPath = path.join(__dirname, 'preload.cjs')
const distIndex = path.join(__dirname, '../dist/index.html')

/**
 * Persistent app data (credentials.env, Chromium localStorage for Settings / Upload /
 * Brand Alias / Export templates / theme, etc.) must survive restarts and Ctrl+C.
 * Previously userData lived under os.tmpdir()/session-<pid>, so every launch wiped Saves.
 */
const persistentUserData = path.join(app.getPath('appData'), 'ORS-NASCO-QC-Tool')

/**
 * Copy the newest per-launch Local State once, so the current OSCrypt key survives
 * into the stable session folder instead of starting over.
 * @param {string} stableSessionDir
 */
function seedSessionEncryptionKey(stableSessionDir) {
  const target = path.join(stableSessionDir, 'Local State')
  if (fs.existsSync(target)) return
  const parent = path.join(os.tmpdir(), 'ors-nasco-qc-session')
  if (!fs.existsSync(parent)) return
  let newest = null
  for (const name of fs.readdirSync(parent)) {
    const candidate = path.join(parent, name, 'Local State')
    if (!fs.existsSync(candidate)) continue
    const mtime = fs.statSync(candidate).mtimeMs
    if (!newest || mtime > newest.mtime) newest = { candidate, mtime }
  }
  if (newest) fs.copyFileSync(newest.candidate, target)
}
try {
  fs.mkdirSync(persistentUserData, { recursive: true })
} catch {
  // Electron will still attempt the path
}
app.setPath('userData', persistentUserData)

// Chromium keeps the safeStorage key in sessionData/Local State. That directory must
// stay stable across launches or every restart makes saved passwords undecryptable.
const persistentSession = path.join(persistentUserData, 'Session')
try {
  fs.mkdirSync(persistentSession, { recursive: true })
  seedSessionEncryptionKey(persistentSession)
  app.setPath('sessionData', persistentSession)
} catch {
  // If sessionData cannot be overridden, continue with default under userData.
}

// GPU/disk caches stay per-process so a second instance does not lock the profile cache.
const sessionCachePath = path.join(os.tmpdir(), 'ors-nasco-qc-cache', `pid-${process.pid}`)
try {
  fs.mkdirSync(sessionCachePath, { recursive: true })
  app.commandLine.appendSwitch('disk-cache-dir', sessionCachePath)
} catch {
  // Cache can fall back to the session directory.
}

// Mitigate blank black windows on some Windows GPU / shared-cache setups.
app.disableHardwareAcceleration()

function loadErrorHtml(message, detail) {
  const safeMessage = String(message ?? 'Failed to load UI')
  const safeDetail = String(detail ?? '')
  return `<!doctype html>
<html><head><meta charset="utf-8"/><title>QC Tool — load error</title>
<style>
  body{margin:0;font-family:Segoe UI,system-ui,sans-serif;background:#0c0c0d;color:#f4f4f5;
    display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px}
  .card{max-width:520px;border:1px solid #262629;border-radius:12px;padding:28px;background:#161618}
  h1{font-size:18px;margin:0 0 12px} p{font-size:13px;line-height:1.5;color:#a1a1aa;margin:0 0 10px}
  code{background:#0c0c0d;padding:2px 6px;border-radius:4px;color:#93c5fd}
</style></head><body><div class="card">
  <h1>${safeMessage}</h1>
  <p>${safeDetail}</p>
  <p>Start the app with <code>npm run dev</code> (Vite + Electron). Do not open Electron alone unless <code>dist/</code> was built.</p>
</div></body></html>`
}

async function resolveDevServerUrl() {
  if (process.env.VITE_DEV_SERVER_URL) {
    return process.env.VITE_DEV_SERVER_URL.replace(/\/?$/, '/')
  }

  // Dev convenience: if someone launches Electron without the helper script,
  // try the common Vite ports before falling back to dist.
  const ports = [6137, 5173, 5174, 4173]
  for (const port of ports) {
    const url = `http://127.0.0.1:${port}/`
    try {
      const res = await fetch(url, { method: 'GET' })
      if (res.ok) return url
    } catch {
      // try next
    }
  }
  return null
}

async function createWindow() {
  if (!fs.existsSync(preloadPath)) {
    console.error(`[electron] Preload script missing: ${preloadPath}`)
  }

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    show: true,
    backgroundColor: '#0c0c0d',
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  })

  const showLoadError = (message, detail) => {
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(loadErrorHtml(message, detail))}`)
  }

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`Failed to load: ${errorCode} - ${errorDescription} (${validatedURL})`)
    if (String(validatedURL).startsWith('data:')) return
    showLoadError(
      'UI failed to load',
      `Error ${errorCode}: ${errorDescription}. URL: ${validatedURL || 'unknown'}`,
    )
  })

  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[electron] Renderer gone:', details)
    showLoadError('Renderer crashed', details?.reason || 'unknown reason')
  })

  try {
    const devUrl = await resolveDevServerUrl()
    if (devUrl) {
      console.log(`[electron] Loading Vite URL: ${devUrl}`)
      await win.loadURL(devUrl)
      if (process.env.ELECTRON_OPEN_DEVTOOLS === '1') {
        win.webContents.openDevTools({ mode: 'detach' })
      }
    } else if (fs.existsSync(distIndex)) {
      console.log(`[electron] Loading packaged UI: ${distIndex}`)
      await win.loadFile(distIndex)
    } else {
      showLoadError(
        'No UI to display',
        'Vite is not running and dist/index.html is missing. Run npm run dev or npm run build.',
      )
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[electron] load failed:', message)
    showLoadError('Could not open the QC Tool UI', message)
  }

  win.once('ready-to-show', () => {
    win.show()
    win.focus()
  })
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('preload-error', (_preloadEvent, failedPath, error) => {
    console.error(`[electron] Preload failed (${failedPath}):`, error)
  })
})

app.whenReady().then(async () => {
  try {
    registerCredentialsIpc()
    registerQcLiveOutputIpc()
    registerQcIpc()
    registerQcExportIpc()
    registerCustomExportIpc()
    registerErrorEngineIpc()
    registerVendorSessionIpc()
    registerBitrix24Ipc()
    registerBrandAliasIpc()
  } catch (err) {
    console.error('[electron] IPC registration failed:', err)
  }

  await createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow()
    }
  })
})

app.on('before-quit', () => {
  closeDefaultQcLiveOutputDb()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
