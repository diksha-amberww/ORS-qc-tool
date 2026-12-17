import type { VendorLoginRequest, VendorLoginResult } from './vendorSessionService'
import { performVendorLoginInProcess } from './vendorSessionService'

function bridge() {
  return typeof window !== 'undefined' ? window.electronAPI?.vendorSession : undefined
}

export async function performVendorLogin(request: VendorLoginRequest): Promise<VendorLoginResult> {
  const api = bridge()
  if (api?.login) {
    return api.login(request)
  }
  return performVendorLoginInProcess(request)
}

/** Stop the active vendor login / Test Login automation (visible browser + headless stub). */
export async function cancelVendorLogin(): Promise<{ ok: true; stopped?: boolean }> {
  const api = bridge()
  if (api?.cancelLogin) {
    return api.cancelLogin()
  }
  return { ok: true, stopped: false }
}

/** Live vendor-login log lines from the Electron main process. */
export function subscribeVendorLoginLogs(onLine: (line: string) => void): () => void {
  const api = bridge()
  if (!api?.onLoginLog) return () => {}
  return api.onLoginLog(onLine)
}
