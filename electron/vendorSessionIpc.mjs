import { ipcMain } from 'electron'
import { CredentialDecryptError, getDecryptedValues } from './credentialsStore.mjs'
import {
  cancelOrsNascoVisibleLogin,
  formatLoginLogLine,
  performOrsNascoVisibleLogin,
} from './vendor/orsNascoVisibleLogin.mjs'

const PORTAL_CREDENTIAL_KEYS = ['QC_PORTAL_URL', 'QC_PORTAL_USERNAME', 'QC_PORTAL_PASSWORD']

/** Reads the credentials file at call time so a save is used on the next login without an app restart. */
async function readVendorPortalCredentials() {
  try {
    const values = await getDecryptedValues(PORTAL_CREDENTIAL_KEYS)
    const email = String(values.QC_PORTAL_USERNAME ?? '').trim()
    const password = String(values.QC_PORTAL_PASSWORD ?? '').trim()
    if (!email || !password) {
      return {
        ok: false,
        error: 'Save Vendor Credentials (Email and Password) on the Credentials page before login.',
      }
    }
    return { ok: true }
  } catch (err) {
    if (err instanceof CredentialDecryptError) {
      return {
        ok: false,
        error: 'Saved Vendor portal password can no longer be read. Enter it again on Credentials, then save.',
      }
    }
    const message = err instanceof Error ? err.message : 'Could not read saved Vendor Credentials.'
    return { ok: false, error: message }
  }
}

/** Abort flag for the short headless stub delay (Test Login / QC login). */
let headlessLoginAbortRequested = false
let headlessLoginRunId = 0

function delayCancellable(ms, runId) {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = () => {
      if (headlessLoginAbortRequested || runId !== headlessLoginRunId) {
        reject(Object.assign(new Error('Vendor login stopped.'), { stopped: true }))
        return
      }
      if (Date.now() - started >= ms) {
        resolve()
        return
      }
      setTimeout(tick, 25)
    }
    tick()
  })
}

export function registerVendorSessionIpc() {
  ipcMain.handle('vendorSession:login', async (event, payload) => {
    if (payload?.vendorLoginRequired === false) {
      return { ok: true, skipped: true }
    }

    const sender = event.sender
    const pushLoginLog = (line) => {
      if (sender && !sender.isDestroyed() && typeof line === 'string') {
        sender.send('vendorSession:loginLog', line)
      }
    }

    // Headless ON (default): preserve existing stub behavior (cancellable).
    const headless = payload?.headless !== false

    if (headless) {
      headlessLoginAbortRequested = false
      const runId = ++headlessLoginRunId
      try {
        pushLoginLog(formatLoginLogLine('WAITING', 'Headless ORS NASCO vendor login'))
        const stored = await readVendorPortalCredentials()
        if (!stored.ok) {
          pushLoginLog(formatLoginLogLine('FAILED', 'Vendor credentials', stored.error))
          return stored
        }
        await delayCancellable(90, runId)
        pushLoginLog(formatLoginLogLine('SUCCESS', 'Headless vendor session ready'))
        return { ok: true }
      } catch (err) {
        if (err && typeof err === 'object' && 'stopped' in err && err.stopped) {
          pushLoginLog(formatLoginLogLine('FAILED', 'Vendor login stopped'))
          return { ok: false, error: 'Vendor login stopped.', stopped: true }
        }
        const message = err instanceof Error ? err.message : 'Vendor login failed.'
        pushLoginLog(formatLoginLogLine('FAILED', 'Vendor login', message))
        return { ok: false, error: message }
      }
    }

    // Headless OFF: open ORS NASCO visibly and log in with saved Vendor Credentials.
    return performOrsNascoVisibleLogin((line) => {
      if (sender && !sender.isDestroyed()) {
        sender.send('vendorSession:loginLog', line)
      }
    })
  })

  ipcMain.handle('vendorSession:cancelLogin', async () => {
    headlessLoginAbortRequested = true
    headlessLoginRunId += 1
    const visible = cancelOrsNascoVisibleLogin()
    return { ok: true, stopped: Boolean(visible?.stopped) }
  })
}
