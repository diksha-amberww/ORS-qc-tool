import { ipcMain } from 'electron'
import {
  clearBatchSessions,
  createBatchSession,
  getBatchRow,
  getBatchSession,
  markBatchDone,
  markBatchPaused,
  markBatchResumed,
  markBatchRunning,
  markBatchStopped,
  newSessionId,
} from './qcBatchStore.mjs'
import { QC_VALIDATE_PREVIEW_ROWS, runUploadValidation } from './qcUploadValidation.mjs'
import { createQcLogEmitter } from './qc/qcLogEmitter.mjs'
import { processQcRow } from './qc/processQcRow.mjs'
import { getDefaultQcLiveOutputDb } from './qcLiveOutputDb.mjs'

const RESEARCH_FIELDS = [
  { key: 'title', label: 'Title', extractKey: 'title' },
  { key: 'brand', label: 'Brand Name', extractKey: 'brand' },
  { key: 'model', label: 'Model Number', extractKey: 'modelNumber' },
  { key: 'pack', label: 'Pack Size', extractKey: 'packSize' },
  { key: 'upc', label: 'UPC', extractKey: 'upc' },
  { key: 'image', label: 'Image', extractKey: 'imageUrl' },
]

function isExtracted(value) {
  const v = String(value ?? '').trim()
  return v !== '' && v !== '—' && v !== '---' && v.toLowerCase() !== 'n/a'
}

function emptyVendorExtract(sku, errorMessage, kind) {
  return {
    source: 'vendor_website',
    sku,
    title: '',
    brand: '',
    line: '',
    modelNumber: '',
    packSize: '',
    upc: '',
    imageUrl: '',
    pageUrl: `https://www.orsnasco.com/product/${encodeURIComponent(sku)}`,
    rawAttributes: {
      scrapeError: errorMessage,
      scrapeKind: kind ?? 'unknown',
      listingFound: false,
    },
  }
}

function buildResearchMissQcResultMain(row, payload) {
  const sku = String(row?.part_sku ?? row?.sku ?? '').trim() || 'SKU-UNKNOWN'
  const amazon = payload.amazonExtract ?? null
  const vendor = payload.vendorExtract ?? emptyVendorExtract(sku, payload.errorMessage, payload.kind)
  const asin = (amazon?.asin && String(amazon.asin).trim()) || String(row?.asin ?? '').trim() || '—'
  const brand = (amazon?.brand && String(amazon.brand).trim()) || String(row?.brand ?? '').trim() || '—'
  const errorMessage = String(payload.errorMessage ?? '').trim() || 'Vendor listing was not found.'

  const comparisons = RESEARCH_FIELDS.map((field) => {
    const sourceValue = String(vendor?.[field.extractKey] ?? '')
    const targetValue = String(amazon?.[field.extractKey] ?? '')
    const vendorOk = isExtracted(sourceValue)
    const amazonOk = isExtracted(targetValue)
    return {
      key: field.key,
      label: field.label,
      sourceValue: sourceValue || '—',
      targetValue: targetValue || '—',
      outcome: 'REVIEW',
      reason:
        !vendorOk && !amazonOk
          ? 'Not extracted from vendor or Amazon'
          : !vendorOk
            ? 'Not extracted from vendor'
            : !amazonOk
              ? 'Not extracted from Amazon'
              : 'Extracted; comparison skipped because the vendor listing was missing',
    }
  })
  comparisons.unshift({
    key: 'error',
    label: 'QC error',
    sourceValue: '—',
    targetValue: errorMessage,
    outcome: 'REVIEW',
    reason: errorMessage,
  })

  return {
    id: sku,
    identity: [
      { key: 'sku', label: 'SKU', value: sku },
      { key: 'listing_id', label: 'ASIN', value: asin },
      { key: 'brand', label: 'Brand', value: brand },
    ],
    verdict: 'MANUAL_REVIEW',
    comparisons,
    sourceColumnLabel: 'Vendor',
    targetColumnLabel: 'Amazon',
    sourceImageUrl: vendor.imageUrl || undefined,
    targetImageUrl: amazon?.imageUrl || undefined,
    sourceRawExtract: vendor,
    targetRawExtract: amazon ?? undefined,
    inputRow: { ...row },
  }
}

function listingPayloadToQcResultMain(payload, row) {
  const identity = Array.isArray(payload.identity) ? payload.identity : []
  const baseId =
    identity.find((f) => f.key === 'sku')?.value ??
    identity.find((f) => f.key === 'listing_id')?.value ??
    identity[0]?.value ??
    'SKU'

  return {
    id: baseId,
    identity,
    verdict: payload.verdict,
    comparisons: (payload.comparisons ?? []).map(
      ({ key, label, sourceValue, targetValue, outcome, reason, score }) => ({
        key,
        label,
        sourceValue,
        targetValue,
        outcome,
        reason,
        score,
      }),
    ),
    sourceColumnLabel: 'Vendor',
    targetColumnLabel: 'Amazon',
    sourceImageUrl: payload.vendorExtract?.imageUrl,
    targetImageUrl: payload.asinExtract?.imageUrl,
    sourceRawExtract: payload.vendorExtract,
    targetRawExtract: payload.asinExtract,
    inputRow: row ? { ...row } : undefined,
    inputTokens: payload.inputTokens,
    outputTokens: payload.outputTokens,
    usageCalls: payload.usageCalls,
  }
}

function withUniqueId(result, seq) {
  const base = (result.id || 'row').trim() || 'row'
  const stamp = `${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 9)}`
  return { ...result, id: `${base}__${stamp}` }
}

function isRetryableKind(kind) {
  return kind !== 'not_found' && kind !== 'parse' && kind !== 'bad_request'
}

export function registerQcIpc() {
  ipcMain.handle('qc:clearUpload', async () => {
    clearBatchSessions()
    return { ok: true }
  })

  ipcMain.handle('qc:validateUpload', async (_event, request) => {
    if (!request || typeof request !== 'object') {
      return { ok: false, errors: ['Invalid validation request'] }
    }
    const result = runUploadValidation(request)
    if (!result.ok) {
      return {
        ok: false,
        errors: result.errors,
        canContinueAnyway: Boolean(result.canContinueAnyway),
      }
    }
    const sessionId = newSessionId()
    createBatchSession(sessionId, request.fieldIds ?? [], result.rows)
    const rowCount = result.rows.length
    const previewRows = result.rows.slice(0, QC_VALIDATE_PREVIEW_ROWS)
    return {
      ok: true,
      sessionId,
      rowCount,
      previewRows,
    }
  })

  ipcMain.handle('qc:startBatch', async (_event, payload) => {
    const sessionId = payload?.sessionId
    if (!sessionId || typeof sessionId !== 'string') {
      return { ok: false, error: 'Missing validation session.' }
    }
    const session = getBatchSession(sessionId)
    if (!session) {
      return { ok: false, error: 'Validation session expired. Run Validate again.' }
    }
    if (session.state !== 'validated') {
      return { ok: false, error: 'This batch was already started or completed.' }
    }
    if (session.rows.length === 0) {
      return { ok: false, error: 'No rows in validated batch.' }
    }
    const running = markBatchRunning(sessionId)
    if (!running) {
      return { ok: false, error: 'Unable to start QC for this session.' }
    }
    return { ok: true, sessionId, total: running.rows.length }
  })

  ipcMain.handle('qc:pauseBatch', async (_event, payload) => {
    const sessionId = payload?.sessionId
    if (!sessionId || typeof sessionId !== 'string') {
      return { ok: false, error: 'Missing validation session.' }
    }
    const session = markBatchPaused(sessionId)
    if (!session) {
      return { ok: false, error: 'QC can only be paused while it is running.' }
    }
    return { ok: true, sessionId, state: session.state }
  })

  ipcMain.handle('qc:resumeBatch', async (_event, payload) => {
    const sessionId = payload?.sessionId
    if (!sessionId || typeof sessionId !== 'string') {
      return { ok: false, error: 'Missing validation session.' }
    }
    const session = markBatchResumed(sessionId)
    if (!session) {
      return { ok: false, error: 'QC can only be resumed while it is paused.' }
    }
    return { ok: true, sessionId, state: session.state }
  })

  ipcMain.handle('qc:stopBatch', async (_event, payload) => {
    const sessionId = payload?.sessionId
    if (!sessionId || typeof sessionId !== 'string') {
      return { ok: false, error: 'Missing validation session.' }
    }
    const session = markBatchStopped(sessionId)
    if (!session) {
      return { ok: false, error: 'QC can only be stopped while running or paused.' }
    }
    return { ok: true, sessionId, state: session.state }
  })

  ipcMain.handle('qc:completeBatch', async (_event, payload) => {
    const sessionId = payload?.sessionId
    if (sessionId && typeof sessionId === 'string') {
      markBatchDone(sessionId)
    }
    return { ok: true }
  })

  ipcMain.handle('qc:processRow', async (event, payload) => {
    const batchLabel = typeof payload?.batchLabel === 'string' ? payload.batchLabel : undefined
    const emit = createQcLogEmitter(event.sender, { batchLabel })
    const rawResponse = await processQcRow(payload, { emit })

    if (!payload?.persistMeta) {
      return rawResponse
    }

    const row =
      payload?.row && typeof payload.row === 'object'
        ? payload.row
        : typeof payload?.sessionId === 'string' && typeof payload?.rowIndex === 'number'
          ? getBatchRow(payload.sessionId, payload.rowIndex)
          : null

    let qcResult = null
    let brandPair = null

    if (rawResponse.ok) {
      qcResult = listingPayloadToQcResultMain(rawResponse.result, row)
      const bf = qcResult.comparisons.find((c) => c.key === 'brand')
      if (bf) {
        brandPair = { sourceValue: bf.sourceValue, targetValue: bf.targetValue }
      }
    } else if (rawResponse.phase === 'vendor') {
      const kind = String(rawResponse.kind ?? 'unknown')
      if (isRetryableKind(kind)) {
        return rawResponse
      }
      qcResult = buildResearchMissQcResultMain(row ?? {}, {
        errorMessage: rawResponse.error,
        kind,
        amazonExtract: rawResponse.amazonExtract,
        vendorExtract: rawResponse.vendorExtract,
      })
    } else {
      qcResult = buildResearchMissQcResultMain(row ?? {}, {
        errorMessage: rawResponse.error,
        kind: 'unknown',
      })
    }

    const seq = Number(payload.persistMeta.seq) || (Number(payload.rowIndex) || 0) + 1
    const unique = withUniqueId(qcResult, seq)
    const db = await getDefaultQcLiveOutputDb()
    const { summary, stats } = db.appendRow(unique, {
      runSeq: payload.persistMeta.runSeq,
      currentBatchLabel: payload.persistMeta.currentBatchLabel,
      startedAt: payload.persistMeta.startedAt,
      batchLabel: batchLabel ?? null,
      source: payload.persistMeta.source ?? 'Upload',
    })

    return {
      ok: true,
      persisted: true,
      summary,
      stats,
      brandPair,
      inputTokens: unique.inputTokens ?? 0,
      outputTokens: unique.outputTokens ?? 0,
      usageCalls: unique.usageCalls,
    }
  })

  ipcMain.handle('qc:getSessionMeta', async (_event, payload) => {
    const sessionId = payload?.sessionId
    if (!sessionId || typeof sessionId !== 'string') {
      return { ok: false, error: 'Missing session id.' }
    }
    const session = getBatchSession(sessionId)
    if (!session) {
      return { ok: false, error: 'Validation session not found.' }
    }
    return {
      ok: true,
      sessionId: session.sessionId,
      total: session.rows.length,
      fieldIds: session.fieldIds,
      state: session.state,
    }
  })

  ipcMain.handle('qc:getSession', async (_event, payload) => {
    const sessionId = payload?.sessionId
    if (!sessionId || typeof sessionId !== 'string') {
      return { ok: false, error: 'Missing session id.' }
    }
    const session = getBatchSession(sessionId)
    if (!session) {
      return { ok: false, error: 'Validation session not found.' }
    }
    return {
      ok: true,
      sessionId: session.sessionId,
      rows: session.rows,
      fieldIds: session.fieldIds,
      state: session.state,
    }
  })
}
