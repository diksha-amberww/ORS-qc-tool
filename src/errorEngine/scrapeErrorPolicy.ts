import type { ScrapeErrorKind } from './types'

/** Missing pages and parse failures cannot be fixed by relogin. */
export function isRetryableScrapeKind(kind: ScrapeErrorKind): boolean {
  return kind !== 'not_found' && kind !== 'parse'
}

/**
 * Error Engine relogin is only for session/transport failures, not missing SKUs.
 */
export function shouldRecoverVendorSession(kind: ScrapeErrorKind): boolean {
  return (
    kind === 'authentication' ||
    kind === 'blocked' ||
    kind === 'timeout' ||
    kind === 'network'
  )
}
