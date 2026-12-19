import type { AppendLogInput } from '../../types/log'
import type { AppSettings } from '../../types/settings'
import { ScrapeOperationError } from '../../errorEngine/types'
import { redactSecrets } from '../../utils/redactSecrets'
import { performVendorLogin } from './vendorSessionApi'

type AppendLog = (input: AppendLogInput) => void

export type VendorLoginGateRefs = {
  sessionReady: { current: boolean }
}

/**
 * Vendor-neutral login gate — called before scraping when `vendorLoginRequired` is ON.
 * Skips entirely when OFF (GLID-style direct scrape).
 */
export async function ensureVendorLoginBeforeScrape(
  settings: Pick<AppSettings, 'vendorLoginRequired' | 'reuseVendorSession' | 'headlessScraping'>,
  refs: VendorLoginGateRefs,
  appendLog: AppendLog,
  batchLabel?: string,
): Promise<void> {
  if (!settings.vendorLoginRequired) {
    return
  }

  const shouldLogin = !settings.reuseVendorSession || !refs.sessionReady.current
  if (!shouldLogin) {
    appendLog({
      category: 'INFO',
      message: 'Reusing vendor session',
      detail: 'ORS NASCO login skipped for this row',
      batchLabel,
    })
    return
  }

  appendLog({
    category: 'LOGIN',
    message: 'Session authentication started',
    detail: settings.reuseVendorSession ? 'reuse session enabled' : 'fresh login',
    batchLabel,
  })

  const login = await performVendorLogin({
    vendorLoginRequired: settings.vendorLoginRequired,
    reuseSession: settings.reuseVendorSession,
    headless: settings.headlessScraping,
    batchLabel,
  })

  if (!login.ok) {
    appendLog({
      category: 'ERROR',
      message: 'Session authentication failed',
      detail: redactSecrets(login.error),
      batchLabel,
    })
    throw new ScrapeOperationError({
      kind: 'authentication',
      message: login.error,
      retryable: settings.vendorLoginRequired,
    })
  }

  if (settings.reuseVendorSession) {
    refs.sessionReady.current = true
  }

  if (login.skipped) {
    appendLog({
      category: 'INFO',
      message: 'Vendor login not required',
      batchLabel,
    })
    return
  }

  appendLog({
    category: 'LOGIN SUCCESSFUL',
    message: 'Session authenticated',
    detail: settings.headlessScraping ? 'headless' : 'visible ORS NASCO browser',
    batchLabel,
  })
}
