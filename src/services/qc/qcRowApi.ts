import { VENDOR_INTEGRATION_ID } from '../../config/vendorIntegration'
import { ScrapeOperationError } from '../../errorEngine/types'
import type { BrandAliasPair } from '../../types/brandAlias'
import type { QcProcessRowResponse } from '../../types/listingExtract'
import type { AppSettings } from '../../types/settings'
import type { QcResult } from '../../types/qc'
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

/**
 * Run one QC row (Electron backend or browser demo fallback).
 * Vendor scrape failures throw `ScrapeOperationError` for the Error Engine.
 */
export async function processQcRowForBatch(
  row: InputRow,
  context: ProcessQcRowContext,
): Promise<QcResult> {
  const bridge = qcBridge()
  if (!bridge?.processRow) {
    await scrapeProductForRow(row, {
      rowIndex: context.rowIndex,
      headless: context.headless,
      batchLabel: context.batchLabel,
      settings: context.settings,
      loginGateRefs: context.loginGateRefs,
      appendLog: context.appendLog,
    })
    return withInputRow(buildQcResultForRow(row, context.settings, context.brandAliases), row)
  }

  const response = await invokeBackendProcessRow(row, context)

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

  return withInputRow(listingQcPayloadToQcResult(response.result), row)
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

  return withInputRow(listingQcPayloadToQcResult(response.result), row)
}
