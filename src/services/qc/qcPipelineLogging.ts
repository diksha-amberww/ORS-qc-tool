import type { QcProcessRowFailure } from '../../types/listingExtract.ts'
import type { QcResult, QcVerdict } from '../../types/qc.ts'
import type { AppendLogInput } from '../../types/log.ts'
import type { InputRow } from '../../utils/inputParse.ts'
import { redactSecrets } from '../../utils/redactSecrets.ts'

type AppendLog = (input: AppendLogInput) => void

function pickSku(row: InputRow | undefined, fallback?: string): string {
  if (row) {
    const sku = (row.part_sku ?? row.sku ?? '').trim()
    if (sku) return sku
  }
  return fallback?.trim() || 'SKU-UNKNOWN'
}

function formatVerdictLabel(verdict: QcVerdict): string {
  return verdict.replace(/_/g, ' ')
}

export type QcRowLogMeta = {
  batchLabel?: string
  /** 1-based index in current batch */
  rowProgress?: string
}

/** SKU verdict after a row finishes (renderer). */
export function logQcRowVerdict(
  appendLog: AppendLog,
  result: QcResult,
  meta: QcRowLogMeta = {},
): void {
  const sku =
    result.identity.find((f) => f.key === 'sku')?.value ??
    result.identity[0]?.value ??
    result.id
  const { batchLabel, rowProgress } = meta
  const progressDetail = rowProgress ? rowProgress : undefined

  if (result.verdict === 'FAIL') {
    appendLog({
      category: 'ERROR',
      message: `QC FAIL — ${sku}`,
      detail: progressDetail ? `${progressDetail} · ${formatVerdictLabel(result.verdict)}` : formatVerdictLabel(result.verdict),
      batchLabel,
    })
    return
  }
  if (result.verdict === 'MANUAL_REVIEW') {
    appendLog({
      category: 'WARNING',
      message: `Manual review required — ${sku}`,
      detail: progressDetail
        ? `${progressDetail} · ${formatVerdictLabel(result.verdict)}`
        : formatVerdictLabel(result.verdict),
      batchLabel,
    })
    return
  }
  appendLog({
    category: 'QC',
    message: `PASS — ${sku}`,
    detail: progressDetail,
    batchLabel,
  })
}

/** Backend row failed before a full QcResult payload (renderer fallback). */
export function logQcProcessRowFailure(
  appendLog: AppendLog,
  failure: QcProcessRowFailure,
  row: InputRow,
  meta: QcRowLogMeta = {},
): void {
  const sku = pickSku(row)
  const { batchLabel, rowProgress } = meta
  const baseDetail = [rowProgress, failure.kind, failure.error].filter(Boolean).join(' · ')
  const detail = redactSecrets(baseDetail)

  if (failure.phase === 'amazon') {
    appendLog({
      category: 'ERROR',
      message: `Amazon catalog load failed — ${sku}`,
      detail,
      batchLabel,
    })
    return
  }
  if (failure.phase === 'vendor') {
    appendLog({
      category: 'ERROR',
      message: `ORS NASCO scrape failed — ${sku}`,
      detail,
      batchLabel,
    })
    return
  }
  appendLog({
    category: 'ERROR',
    message: `Listing comparison failed — ${sku}`,
    detail,
    batchLabel,
  })
}

const VENDOR_LOGIN_LINE_RE =
  /^\[[\d:.]+\]\s+(SUCCESS|FAILED|WAITING)\s+—\s+(.+?)(?:\s+—\s+(.+))?$/u

/** Map ORS NASCO visible-login log lines into structured Logs entries. */
export function vendorLoginLineToAppendLog(line: string): AppendLogInput | null {
  const trimmed = redactSecrets(line.trim())
  if (!trimmed) return null

  const match = trimmed.match(VENDOR_LOGIN_LINE_RE)
  if (!match) {
    return { category: 'LOGIN', message: trimmed }
  }

  const status = match[1]
  const message = match[2].trim()
  const reason = match[3]?.trim()

  if (status === 'SUCCESS') {
    return {
      category: 'LOGIN SUCCESSFUL',
      message: redactSecrets(message),
      detail: reason ? redactSecrets(reason) : undefined,
    }
  }
  if (status === 'FAILED') {
    return {
      category: 'ERROR',
      message: `Vendor login — ${redactSecrets(message)}`,
      detail: reason ? redactSecrets(reason) : undefined,
    }
  }
  return {
    category: 'INFO',
    message: `Vendor login — ${redactSecrets(message)}`,
    detail: reason ? redactSecrets(reason) : undefined,
  }
}