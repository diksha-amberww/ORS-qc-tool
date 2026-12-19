import type {
  LiveOutputFilter,
  LiveOutputRowSummary,
  LiveOutputStats,
  QcResult,
} from '../types/qc'
import { isElectronDesktop } from '../utils/electronBridge'
import { tokenCostUsd } from '../utils/aiPricing'
import { isQcExportException } from '../utils/qcExport'
import {
  liveOutputAsin,
  liveOutputBrand,
  liveOutputCompareYesNo,
  liveOutputReason,
  liveOutputSku,
  liveOutputSource,
} from '../utils/liveOutputTable'
import type { QcThresholdSettings } from '../types/settings'

const EMPTY_STATS: LiveOutputStats = {
  totalCount: 0,
  counts: { all: 0, pass: 0, fail: 0, manual: 0, exceptions: 0 },
  batchCounts: { pass: 0, fail: 0, manual: 0 },
  aiTotals: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
  runSeq: 0,
  currentBatchLabel: null,
  startedAt: null,
  batchOrigin: 0,
  discoveredSchema: {
    sourceLabel: 'Vendor',
    targetLabel: 'Amazon',
    identityFields: [],
    comparisonFields: [],
  },
}

const DEFAULT_THRESHOLDS: QcThresholdSettings = {
  titleSimilarityPercent: 70,
  imageSimilarityPercent: 70,
}

// Browser-only fallback store (used when running `npm run dev:web` without Electron).
const browserResults: QcResult[] = []
const browserSummaries: LiveOutputRowSummary[] = []
let browserMeta: LiveOutputStats = structuredClone(EMPTY_STATS)

function hasElectronBridge(): boolean {
  return isElectronDesktop() && Boolean(window.electronAPI?.qcLiveOutput?.getStats)
}

export function buildSummaryFromQcResult(
  result: QcResult,
  seq: number,
  meta?: { batchLabel?: string | null; source?: string },
): LiveOutputRowSummary {
  const inputTokens = Math.max(0, Number(result.inputTokens) || 0)
  const outputTokens = Math.max(0, Number(result.outputTokens) || 0)
  return {
    seq,
    id: result.id,
    batchLabel: meta?.batchLabel ?? null,
    source: meta?.source ?? liveOutputSource(result),
    verdict: result.verdict,
    isException: isQcExportException(result),
    sku: liveOutputSku(result),
    asin: liveOutputAsin(result),
    brand: liveOutputBrand(result),
    brandRes: liveOutputCompareYesNo(result, 'brand', DEFAULT_THRESHOLDS, []),
    modelRes: liveOutputCompareYesNo(result, 'model', DEFAULT_THRESHOLDS, []),
    packRes: liveOutputCompareYesNo(result, 'pack', DEFAULT_THRESHOLDS, []),
    upcRes: liveOutputCompareYesNo(result, 'upc', DEFAULT_THRESHOLDS, []),
    titleRes: liveOutputCompareYesNo(result, 'title', DEFAULT_THRESHOLDS, []),
    imageRes: liveOutputCompareYesNo(result, 'image', DEFAULT_THRESHOLDS, []),
    reason: liveOutputReason(result, DEFAULT_THRESHOLDS, []),
    identitySummary: result.identity.map((f) => f.value).filter(Boolean).join(' · ') || result.id,
    inputTokens,
    outputTokens,
    costUsd: tokenCostUsd(inputTokens, outputTokens, result.usageCalls),
    createdAt: Date.now(),
  }
}

export function createEmptyLiveOutputStats(): LiveOutputStats {
  return structuredClone(EMPTY_STATS)
}

export async function getLiveOutputStats(): Promise<LiveOutputStats> {
  if (hasElectronBridge()) {
    const res = await window.electronAPI!.qcLiveOutput!.getStats()
    return res.stats
  }
  return structuredClone(browserMeta)
}

export async function startLiveOutputBatchMeta(payload: {
  runSeq?: number
  currentBatchLabel?: string | null
  startedAt?: number | null
}): Promise<LiveOutputStats> {
  if (hasElectronBridge()) {
    const res = await window.electronAPI!.qcLiveOutput!.startBatchMeta(payload)
    if (res.ok) return res.stats
    return getLiveOutputStats()
  }
  browserMeta = {
    ...browserMeta,
    batchOrigin: browserMeta.totalCount,
    batchCounts: { pass: 0, fail: 0, manual: 0 },
    runSeq: payload.runSeq ?? browserMeta.runSeq,
    currentBatchLabel: payload.currentBatchLabel ?? browserMeta.currentBatchLabel,
    startedAt: payload.startedAt ?? browserMeta.startedAt,
  }
  return structuredClone(browserMeta)
}

export async function appendLiveOutputRow(
  result: QcResult,
  metaPatch?: {
    runSeq?: number
    currentBatchLabel?: string | null
    startedAt?: number | null
    batchLabel?: string | null
    source?: string
  },
): Promise<{ summary: LiveOutputRowSummary; stats: LiveOutputStats }> {
  if (hasElectronBridge()) {
    const res = await window.electronAPI!.qcLiveOutput!.appendRow({ result, metaPatch })
    if (res.ok) {
      return { summary: res.summary, stats: res.stats }
    }
    throw new Error(res.error)
  }

  const seq = browserResults.length + 1
  const summary = buildSummaryFromQcResult(result, seq, {
    batchLabel: metaPatch?.batchLabel ?? browserMeta.currentBatchLabel,
    source: metaPatch?.source ?? 'Upload',
  })
  browserResults.push(result)
  browserSummaries.push(summary)

  browserMeta.totalCount += 1
  browserMeta.counts.all = browserMeta.totalCount
  if (summary.verdict === 'PASS') {
    browserMeta.counts.pass += 1
    browserMeta.batchCounts.pass += 1
  } else if (summary.verdict === 'FAIL') {
    browserMeta.counts.fail += 1
    browserMeta.batchCounts.fail += 1
  } else {
    browserMeta.counts.manual += 1
    browserMeta.batchCounts.manual += 1
  }
  if (summary.isException) browserMeta.counts.exceptions += 1
  browserMeta.aiTotals.inputTokens += summary.inputTokens
  browserMeta.aiTotals.outputTokens += summary.outputTokens
  browserMeta.aiTotals.costUsd += summary.costUsd
  if (metaPatch?.runSeq != null) browserMeta.runSeq = Math.max(browserMeta.runSeq, metaPatch.runSeq)
  if (metaPatch?.currentBatchLabel !== undefined) browserMeta.currentBatchLabel = metaPatch.currentBatchLabel
  if (metaPatch?.startedAt != null) browserMeta.startedAt = metaPatch.startedAt

  return { summary, stats: structuredClone(browserMeta) }
}

export async function getLiveOutputPage(params: {
  page?: number
  pageSize?: number
  order?: 'desc' | 'asc'
  filter?: LiveOutputFilter
} = {}): Promise<{ items: LiveOutputRowSummary[]; totalItems: number }> {
  if (hasElectronBridge()) {
    const res = await window.electronAPI!.qcLiveOutput!.getPage(params)
    return { items: res.items, totalItems: res.totalItems }
  }
  const filter = params.filter ?? 'all'
  const filtered = browserSummaries.filter((row) => {
    if (filter === 'pass') return row.verdict === 'PASS'
    if (filter === 'fail') return row.verdict === 'FAIL'
    if (filter === 'manual') return row.verdict === 'MANUAL_REVIEW'
    if (filter === 'exceptions') return row.isException
    return true
  })
  const ordered = params.order === 'asc' ? filtered : [...filtered].reverse()
  const pageSize = Math.max(1, params.pageSize ?? 25)
  const page = Math.max(1, params.page ?? 1)
  const start = (page - 1) * pageSize
  return {
    items: ordered.slice(start, start + pageSize),
    totalItems: ordered.length,
  }
}

export async function getLiveOutputDetail(id: string): Promise<QcResult | null> {
  if (hasElectronBridge()) {
    const res = await window.electronAPI!.qcLiveOutput!.getDetail({ id })
    return res.detail
  }
  return browserResults.find((r) => r.id === id) ?? null
}

export async function getLiveOutputPreviewDetails(params: {
  filter?: LiveOutputFilter
  limit?: number
  order?: 'desc' | 'asc'
} = {}): Promise<QcResult[]> {
  if (hasElectronBridge()) {
    const res = await window.electronAPI!.qcLiveOutput!.getPreviewDetails(params)
    return res.items
  }
  const filter = params.filter ?? 'all'
  const filtered = browserResults.filter((r) => {
    if (filter === 'pass') return r.verdict === 'PASS'
    if (filter === 'fail') return r.verdict === 'FAIL'
    if (filter === 'manual') return r.verdict === 'MANUAL_REVIEW'
    if (filter === 'exceptions') return isQcExportException(r)
    return true
  })
  const ordered = params.order === 'asc' ? filtered : [...filtered].reverse()
  return ordered.slice(0, params.limit ?? 10)
}

export async function clearLiveOutputHistory(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (hasElectronBridge()) {
    return window.electronAPI!.qcLiveOutput!.clear()
  }
  browserResults.length = 0
  browserSummaries.length = 0
  browserMeta = structuredClone(EMPTY_STATS)
  return { ok: true }
}

/** Browser-only helper for in-process fallback exports. */
export function getBrowserFallbackResults(): QcResult[] {
  return browserResults
}
