/** QC tool codenames are at most four characters (vendor-supplied at integration time). */
export const QC_TOOL_CODENAME_LENGTH = 4

export const DEFAULT_QC_TOOL_CODENAME = 'ORS'

/** Full vendor display name for vendor-neutral UI (set per vendor integration). */
export const DEFAULT_QC_TOOL_VENDOR_DISPLAY_NAME = 'ORS NASCO'

/** Normalize any vendor value to an uppercase display string of at most 4 characters (no padding). */
export function formatQcToolCodename(codename: string): string {
  const cleaned = codename.trim().toUpperCase().replace(/\s+/g, '')
  return cleaned.slice(0, QC_TOOL_CODENAME_LENGTH)
}
