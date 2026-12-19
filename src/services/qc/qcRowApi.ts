import { VENDOR_INTEGRATION_ID } from '../../config/vendorIntegration'
import { ScrapeOperationError } from '../../errorEngine/types'
import type { BrandAliasPair } from '../../types/brandAlias'
import type { ClaudeUsageCall, QcProcessRowResponse } from '../../types/listingExtract'
import type { AppSettings } from '../../types/settings'
import type { LiveOutputRowSummary, LiveOutputStats, QcResult } from '../../types/qc'
import type { InputRow } from '../../utils/inputParse'
import { isRetryableScrapeKind } from '../../errorEngine/scrapeErrorPolicy'
import { normalizeScrapeErrorKind } from '../errorEngine/errorEngineService'
import { scrapeProductForRow } from '../scraping/vendorScrape'
import { buildQcResultForRow } from './qcEngineService'
import {
  buildFailedQcResult,
  buildResearchMissQcResult,
  listingQcPayloadToQcResult,
} from './listingQcMapper'
import { appendLiveOutputRow } from '../qcLiveOutputApi'
import type { AppendLogInput } from '../../types/log'
import type { VendorLoginGateRefs } from '../vendorSession/vendorLoginGate'

export type ProcessQcRowContext = {
  rowIndex: number
  headless: boolean
  batchLabel?: string
  settings: AppSettings
  brandAliases: readonly BrandAliasPair[]
  brandCompanyTable?: readonly BrandAliasPair[]
  loginGateRefs: VendorLoginGateRefs
  appendLog: (input: AppendLogInput) => void
}

function qcBridge() {
  return typeof window !== 'undefined' ? window.electronAPI?.qc : undefined
}

function withInputRow(result: QcResult, row: InputRow): QcResult {
  return { ...result, inputRow: { ...row } }
}

function withUniqueLiveOutputId(result: QcResult, seq: number): QcResult {
  const base = (result.id || 'row').trim() || 'row'
  const stamp = `${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 9)}`
  return { ...result, id: `${base}__${stamp}` }
}

export type PersistedBatchRowOutcome = {
  summary: LiveOutputRowSummary
  stats: LiveOutputStats
  brandPair: { sourceValue: string; targetValue: string } | null
  inputTokens: number
  outputTokens: number
  usageCalls?: ClaudeUsageCall[]
}

/**
 * Run one batch row and persist directly to SQLite (Main process when Electron is available,
 * avoiding sending full raw SP-API extracts back over IPC).
 */
export async function processAndPersistBatchRow(
  params: {
    sessionId: string
    row?: InputRow
    rowIndex: number
    persistMeta: {
      seq: number
      runSeq: number
      currentBatchLabel: string | null
      startedAt: number | null
      source?: string
    }
  },
  context: ProcessQcRowContext,
): Promise<PersistedBatchRowOutcome> {
  const bridge = qcBridge()
  if (bridge?.processRow) {
    const response = await bridge.processRow({
      sessionId: params.sessionId,
      rowIndex: params.rowIndex,
      headless: context.headless,
      batchLabel: context.batchLabel,
      vendorId: VENDOR_INTEGRATION_ID,
      settings: {
        titleSimilarityPercent: context.settings.titleSimilarityPercent,
        imageSimilarityPercent: context.settings.imageSimilarityPercent,
      },
      persistMeta: params.persistMeta,
    })

    if (!response.ok) {
      const kind = normalizeScrapeErrorKind(response.kind)
      throw new ScrapeOperationError({
        kind,
        message: response.error,
        sku: String(params.row?.part_sku ?? params.row?.sku ?? ''),
        retryable: isRetryableScrapeKind(kind),
      })
    }

    if (response.persisted) {
      return {
        summary: response.summary,
        stats: response.stats,
        brandPair: response.brandPair,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
        usageCalls: response.usageCalls,
      }
    }

    // Fallback if backend returned non-persisted payload
    const qcResult = withUniqueLiveOutputId(
      withInputRow(listingQcPayloadToQcResult(response.result), params.row ?? {}),
      params.persistMeta.seq,
    )
    const { summary, stats } = await appendLiveOutputRow(qcResult, {
      runSeq: params.persistMeta.runSeq,
      currentBatchLabel: params.persistMeta.currentBatchLabel,
      startedAt: params.persistMeta.startedAt,
      batchLabel: context.batchLabel ?? null,
      source: params.persistMeta.source ?? 'Upload',
    })
    const bf = qcResult.comparisons.find((c) => c.key === 'brand')
    return {
      summary,
      stats,
      brandPair: bf ? { sourceValue: bf.sourceValue, targetValue: bf.targetValue } : null,
      inputTokens: qcResult.inputTokens ?? 0,
      outputTokens: qcResult.outputTokens ?? 0,
      usageCalls: qcResult.usageCalls,
    }
  }

  // Browser demo fallback (no Electron)
  const row = params.row ?? {}
  await scrapeProductForRow(row, {
    rowIndex: params.rowIndex,
    headless: context.headless,
    batchLabel: context.batchLabel,
    settings: context.settings,
    loginGateRefs: context.loginGateRefs,
    appendLog: context.appendLog,
  })
  const built = withUniqueLiveOutputId(
    withInputRow(buildQcResultForRow(row, context.settings, context.brandAliases), row),
    params.persistMeta.seq,
  )
  const { summary, stats } = await appendLiveOutputRow(built, {
    runSeq: params.persistMeta.runSeq,
    currentBatchLabel: params.persistMeta.currentBatchLabel,
    startedAt: params.persistMeta.startedAt,
    batchLabel: context.batchLabel ?? null,
    source: params.persistMeta.source ?? 'Upload',
  })
  const bf = built.comparisons.find((c) => c.key === 'brand')
  return {
    summary,
    stats,
    brandPair: bf ? { sourceValue: bf.sourceValue, targetValue: bf.targetValue } : null,
    inputTokens: built.inputTokens ?? 0,
    outputTokens: built.outputTokens ?? 0,
    usageCalls: built.usageCalls,
  }
}

async function invokeBackendProcessRow(
  row: InputRow,
  context: ProcessQcRowContext,
): Promise<QcProcessRowResponse> {
  const bridge = qcBridge()
  if (!bridge?.processRow) {
    throw new Error('QC backend bridge unavailable')
  }
  return bridge.processRow({
    row,
    rowIndex: context.rowIndex,
    headless: context.headless,
    batchLabel: context.batchLabel,
    vendorId: VENDOR_INTEGRATION_ID,
    settings: {
      titleSimilarityPercent: context.settings.titleSimilarityPercent,
      imageSimilarityPercent: context.settings.imageSimilarityPercent,
    },
    brandCompanyTable: [...(context.brandCompanyTable ?? context.brandAliases)],
    brandAliases: [...(context.brandCompanyTable ?? context.brandAliases)],
  })
}

/** Single-row QC for Sandbox (backend when Electron is available). */
export async function processQcRowForSandbox(
  row: InputRow,
  context: Omit<ProcessQcRowContext, 'loginGateRefs' | 'appendLog'> & {
    loginGateRefs?: VendorLoginGateRefs
    appendLog?: (input: AppendLogInput) => void
  },
): Promise<QcResult> {
  const bridge = qcBridge()
  if (!bridge?.processRow) {
    return withInputRow(buildQcResultForRow(row, context.settings, context.brandAliases), row)
  }

  const response = await invokeBackendProcessRow(row, {
    ...context,
    loginGateRefs: context.loginGateRefs ?? { sessionReady: { current: true } },
    appendLog: context.appendLog ?? (() => {}),
  })

  if (!response.ok) {
    if (response.phase === 'vendor') {
      const kind = normalizeScrapeErrorKind(response.kind)
      if (!isRetryableScrapeKind(kind)) {
        return withInputRow(
          buildResearchMissQcResult(row, {
            errorMessage: response.error,
            kind,
            amazonExtract: response.amazonExtract,
            vendorExtract: response.vendorExtract,
          }),
          row,
        )
      }
      throw new ScrapeOperationError({
        kind,
        message: response.error,
        sku: String(row.part_sku ?? row.sku ?? ''),
        retryable: true,
      })
    }
    return withInputRow(buildFailedQcResult(row, response.error), row)
  }

  if (response.persisted) {
    throw new Error('Unexpected persisted response in sandbox mode')
  }

  return withInputRow(listingQcPayloadToQcResult(response.result), row)
}
