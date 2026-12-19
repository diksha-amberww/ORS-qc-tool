import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync, gzipSync } from 'node:zlib'
import { isQcExportException } from './qcExport.mjs'

const HAIKU_PROMPT_TIER_MAX = 100_000
const HAIKU_INPUT_PER_M_STANDARD = 0.1
const HAIKU_OUTPUT_PER_M_STANDARD = 0.5
const HAIKU_INPUT_PER_M_LONG = 0.5
const HAIKU_OUTPUT_PER_M_LONG = 2.5

function computeCallCostUsd(inputTokens, outputTokens) {
  const input = Math.max(0, Number(inputTokens) || 0)
  const output = Math.max(0, Number(outputTokens) || 0)
  const isLong = input > HAIKU_PROMPT_TIER_MAX
  const inRate = isLong ? HAIKU_INPUT_PER_M_LONG : HAIKU_INPUT_PER_M_STANDARD
  const outRate = isLong ? HAIKU_OUTPUT_PER_M_LONG : HAIKU_OUTPUT_PER_M_STANDARD
  return (input / 1_000_000) * inRate + (output / 1_000_000) * outRate
}

function computeResultCostUsd(result) {
  if (Array.isArray(result?.usageCalls) && result.usageCalls.length > 0) {
    let sum = 0
    for (const call of result.usageCalls) {
      sum += computeCallCostUsd(call?.inputTokens, call?.outputTokens)
    }
    return sum
  }
  return computeCallCostUsd(result?.inputTokens, result?.outputTokens)
}

function identityValue(result, ...keys) {
  const list = Array.isArray(result?.identity) ? result.identity : []
  for (const key of keys) {
    const field = list.find((f) => f && f.key === key)
    if (typeof field?.value === 'string' && field.value.trim()) {
      return field.value.trim()
    }
  }
  return '—'
}

function comparisonOutcomeRes(result, key) {
  const list = Array.isArray(result?.comparisons) ? result.comparisons : []
  const field = list.find((c) => c && c.key === key)
  if (!field) return '—'
  if (field.outcome === 'MATCH') return 'YES'
  if (field.outcome === 'MISMATCH') return 'NO'
  return '—'
}

function computeLiveOutputReason(result) {
  const comparisons = Array.isArray(result?.comparisons) ? result.comparisons : []
  const errorField = comparisons.find((c) => c && c.key === 'error')
  if (typeof errorField?.targetValue === 'string' && errorField.targetValue.trim()) {
    return errorField.targetValue.trim()
  }
  if (result?.verdict === 'PASS') return '—'

  const mismatches = []
  const reviews = []
  for (const field of comparisons) {
    if (!field || field.key === 'error') continue
    if (field.outcome === 'MISMATCH') {
      mismatches.push(field)
    } else if (field.outcome === 'REVIEW') {
      reviews.push(field)
    }
  }

  if (mismatches.length === 1) {
    const field = mismatches[0]
    if (field.key === 'brand' && field.reason) {
      return `FAIL: Brand — ${field.reason}`
    }
    return `FAIL: ${field.label || field.key} Mismatch`
  }
  if (mismatches.length > 1) {
    return `FAIL: ${mismatches.map((f) => f.label || f.key).join(', ')}`
  }

  for (const field of reviews) {
    if (field.key === 'brand' && field.reason) {
      return `NEEDS REVIEW: Brand — ${field.reason}`
    }
  }

  if (result?.verdict === 'MANUAL_REVIEW') return 'Manual review required'
  if (result?.verdict === 'FAIL') return 'FAIL: Verdict'
  return '—'
}

function buildIdentitySummary(result) {
  const list = Array.isArray(result?.identity) ? result.identity : []
  const parts = []
  for (const f of list) {
    if (typeof f?.value === 'string' && f.value.trim()) {
      parts.push(f.value.trim())
    }
  }
  return parts.join(' · ') || String(result?.id ?? '')
}

function buildRowSummaryFromDbRow(row) {
  return {
    seq: row.seq,
    id: row.id,
    batchLabel: row.batch_label ?? null,
    source: row.source,
    verdict: row.verdict,
    isException: Boolean(row.is_exception),
    sku: row.sku,
    asin: row.asin,
    brand: row.brand,
    brandRes: row.brand_res,
    modelRes: row.model_res,
    packRes: row.pack_res,
    upcRes: row.upc_res,
    titleRes: row.title_res,
    imageRes: row.image_res,
    reason: row.reason,
    identitySummary: row.identity_summary,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    costUsd: row.cost_usd,
    createdAt: row.created_at,
  }
}

function isValidQcResult(value) {
  if (!value || typeof value !== 'object') return false
  return (
    typeof value.id === 'string' &&
    Array.isArray(value.identity) &&
    Array.isArray(value.comparisons) &&
    (value.verdict === 'PASS' || value.verdict === 'FAIL' || value.verdict === 'MANUAL_REVIEW')
  )
}

function filterWhereClause(filter) {
  if (filter === 'pass') return `WHERE verdict = 'PASS'`
  if (filter === 'fail') return `WHERE verdict = 'FAIL'`
  if (filter === 'manual') return `WHERE verdict = 'MANUAL_REVIEW'`
  if (filter === 'exceptions') return `WHERE is_exception = 1`
  return ''
}

const DEFAULT_LOG_CATEGORIES = [
  'SYSTEM',
  'SCRAPING',
  'AI',
  'QC',
  'LOGIN',
  'LOGIN SUCCESSFUL',
  'SESSION EXPIRED',
  'ERROR',
  'INFO',
  'WARN',
]

/**
 * Create a SQLite WAL-backed Live Output & Logs store.
 * @param {{ dbPath: string, legacyJsonPath?: string | null }} options
 */
export function createQcLiveOutputDb({ dbPath, legacyJsonPath = null }) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA temp_store = MEMORY;
    PRAGMA foreign_keys = ON;
  `)

  db.exec(`
    CREATE TABLE IF NOT EXISTS qc_results (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT UNIQUE NOT NULL,
      batch_label TEXT,
      source TEXT NOT NULL DEFAULT 'Upload',
      verdict TEXT NOT NULL,
      is_exception INTEGER NOT NULL DEFAULT 0,
      sku TEXT NOT NULL DEFAULT '—',
      asin TEXT NOT NULL DEFAULT '—',
      brand TEXT NOT NULL DEFAULT '—',
      brand_res TEXT NOT NULL DEFAULT '—',
      model_res TEXT NOT NULL DEFAULT '—',
      pack_res TEXT NOT NULL DEFAULT '—',
      upc_res TEXT NOT NULL DEFAULT '—',
      title_res TEXT NOT NULL DEFAULT '—',
      image_res TEXT NOT NULL DEFAULT '—',
      reason TEXT NOT NULL DEFAULT '—',
      identity_summary TEXT NOT NULL DEFAULT '',
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      cost_usd REAL NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_qc_results_verdict_seq ON qc_results(verdict, seq DESC);
    CREATE INDEX IF NOT EXISTS idx_qc_results_exception_seq ON qc_results(is_exception, seq DESC);

    CREATE TABLE IF NOT EXISTS qc_result_details (
      id TEXT PRIMARY KEY REFERENCES qc_results(id) ON DELETE CASCADE,
      detail_gzip BLOB NOT NULL
    );

    CREATE TABLE IF NOT EXISTS qc_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS qc_logs (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL,
      at INTEGER NOT NULL,
      category TEXT NOT NULL,
      message TEXT NOT NULL,
      detail TEXT,
      batch_label TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_qc_logs_cat_seq ON qc_logs(category, seq);
  `)

  const stmtGetMeta = db.prepare(`SELECT value FROM qc_meta WHERE key = ?`)
  const stmtSetMeta = db.prepare(
    `INSERT INTO qc_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  )
  const stmtAllMeta = db.prepare(`SELECT key, value FROM qc_meta`)
  const stmtInsertResult = db.prepare(`
    INSERT INTO qc_results (
      id, batch_label, source, verdict, is_exception,
      sku, asin, brand,
      brand_res, model_res, pack_res, upc_res, title_res, image_res,
      reason, identity_summary, input_tokens, output_tokens, cost_usd, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const stmtInsertDetail = db.prepare(`
    INSERT INTO qc_result_details (id, detail_gzip) VALUES (?, ?)
  `)
  const stmtGetDetail = db.prepare(`SELECT detail_gzip FROM qc_result_details WHERE id = ?`)
  const stmtInsertLog = db.prepare(`
    INSERT INTO qc_logs (id, at, category, message, detail, batch_label) VALUES (?, ?, ?, ?, ?, ?)
  `)

  function readMetaMap() {
    const map = new Map()
    for (const row of stmtAllMeta.all()) {
      map.set(row.key, row.value)
    }
    return map
  }

  function readNumMeta(map, key, fallback = 0) {
    const raw = map.get(key)
    if (raw == null) return fallback
    const n = Number(raw)
    return Number.isFinite(n) ? n : fallback
  }

  function readJsonMeta(map, key, fallback) {
    const raw = map.get(key)
    if (!raw) return fallback
    try {
      return JSON.parse(raw)
    } catch {
      return fallback
    }
  }

  // In-memory cache of discovered schema keys so we only write qc_meta JSON when a new key appears.
  const initialMeta = readMetaMap()
  let cachedSourceLabel = initialMeta.get('sourceColumnLabel') || 'Vendor'
  let cachedTargetLabel = initialMeta.get('targetColumnLabel') || 'Amazon'
  let discoveredIdentity = readJsonMeta(initialMeta, 'discoveredIdentity', [])
  let discoveredComparison = readJsonMeta(initialMeta, 'discoveredComparison', [])
  let identityKeySet = new Set(discoveredIdentity.map((f) => f.key))
  let comparisonKeySet = new Set(discoveredComparison.map((f) => f.key))

  function resetSchemaCache() {
    cachedSourceLabel = 'Vendor'
    cachedTargetLabel = 'Amazon'
    discoveredIdentity = []
    discoveredComparison = []
    identityKeySet = new Set()
    comparisonKeySet = new Set()
  }

  function ensureMetaDefaults() {
    const map = readMetaMap()
    const defaults = [
      ['runSeq', '0'],
      ['currentBatchLabel', ''],
      ['startedAt', ''],
      ['batchOrigin', '0'],
      ['totalCount', '0'],
      ['passCount', '0'],
      ['failCount', '0'],
      ['manualCount', '0'],
      ['exceptionCount', '0'],
      ['batchPassCount', '0'],
      ['batchFailCount', '0'],
      ['batchManualCount', '0'],
      ['totalInputTokens', '0'],
      ['totalOutputTokens', '0'],
      ['totalCostUsd', '0'],
      ['sourceColumnLabel', 'Vendor'],
      ['targetColumnLabel', 'Amazon'],
      ['discoveredIdentity', '[]'],
      ['discoveredComparison', '[]'],
    ]
    for (const [k, v] of defaults) {
      if (!map.has(k)) stmtSetMeta.run(k, v)
    }
  }
  ensureMetaDefaults()

  function getStats() {
    const map = readMetaMap()
    const totalCount = readNumMeta(map, 'totalCount', 0)
    const passCount = readNumMeta(map, 'passCount', 0)
    const failCount = readNumMeta(map, 'failCount', 0)
    const manualCount = readNumMeta(map, 'manualCount', 0)
    const exceptionCount = readNumMeta(map, 'exceptionCount', 0)
    const startedRaw = map.get('startedAt')
    const startedAt = startedRaw ? Number(startedRaw) : null
    const batchLabel = map.get('currentBatchLabel') || null

    return {
      totalCount,
      counts: {
        all: totalCount,
        pass: passCount,
        fail: failCount,
        manual: manualCount,
        exceptions: exceptionCount,
      },
      batchCounts: {
        pass: readNumMeta(map, 'batchPassCount', 0),
        fail: readNumMeta(map, 'batchFailCount', 0),
        manual: readNumMeta(map, 'batchManualCount', 0),
      },
      aiTotals: {
        inputTokens: readNumMeta(map, 'totalInputTokens', 0),
        outputTokens: readNumMeta(map, 'totalOutputTokens', 0),
        costUsd: readNumMeta(map, 'totalCostUsd', 0),
      },
      runSeq: readNumMeta(map, 'runSeq', 0),
      currentBatchLabel: batchLabel,
      startedAt: startedAt && Number.isFinite(startedAt) ? startedAt : null,
      batchOrigin: readNumMeta(map, 'batchOrigin', 0),
      discoveredSchema: {
        sourceLabel: cachedSourceLabel,
        targetLabel: cachedTargetLabel,
        identityFields: discoveredIdentity,
        comparisonFields: discoveredComparison,
      },
    }
  }

  function insertRowInternal(result, metaPatch) {
    const createdAt = Date.now()
    const sku = identityValue(result, 'sku', 'part_sku', 'vendor_sku') || result.id || '—'
    const asin = identityValue(result, 'listing_id', 'asin')
    const brand = identityValue(result, 'brand', 'line')
    const verdict = result.verdict === 'PASS' || result.verdict === 'FAIL' ? result.verdict : 'MANUAL_REVIEW'
    const isException = isQcExportException(result) ? 1 : 0
    const brandRes = comparisonOutcomeRes(result, 'brand')
    const modelRes = comparisonOutcomeRes(result, 'model')
    const packRes = comparisonOutcomeRes(result, 'pack')
    const upcRes = comparisonOutcomeRes(result, 'upc')
    const titleRes = comparisonOutcomeRes(result, 'title')
    const imageRes = comparisonOutcomeRes(result, 'image')
    const reason = computeLiveOutputReason(result)
    const idSummary = buildIdentitySummary(result)
    const inputTokens = Math.max(0, Number(result.inputTokens) || 0)
    const outputTokens = Math.max(0, Number(result.outputTokens) || 0)
    const costUsd = computeResultCostUsd(result)
    const source = metaPatch?.source || 'Upload'
    const batchLabel =
      metaPatch?.batchLabel !== undefined
        ? metaPatch.batchLabel
        : stmtGetMeta.get('currentBatchLabel')?.value || null

    const gzipped = gzipSync(Buffer.from(JSON.stringify(result), 'utf8'), { level: 1 })

    const info = stmtInsertResult.run(
      result.id,
      batchLabel || null,
      source,
      verdict,
      isException,
      sku,
      asin,
      brand,
      brandRes,
      modelRes,
      packRes,
      upcRes,
      titleRes,
      imageRes,
      reason,
      idSummary,
      inputTokens,
      outputTokens,
      costUsd,
      createdAt,
    )
    stmtInsertDetail.run(result.id, gzipped)

    // Update counters atomically
    const map = readMetaMap()
    const nextTotal = readNumMeta(map, 'totalCount', 0) + 1
    stmtSetMeta.run('totalCount', String(nextTotal))
    if (verdict === 'PASS') {
      stmtSetMeta.run('passCount', String(readNumMeta(map, 'passCount', 0) + 1))
      stmtSetMeta.run('batchPassCount', String(readNumMeta(map, 'batchPassCount', 0) + 1))
    } else if (verdict === 'FAIL') {
      stmtSetMeta.run('failCount', String(readNumMeta(map, 'failCount', 0) + 1))
      stmtSetMeta.run('batchFailCount', String(readNumMeta(map, 'batchFailCount', 0) + 1))
    } else {
      stmtSetMeta.run('manualCount', String(readNumMeta(map, 'manualCount', 0) + 1))
      stmtSetMeta.run('batchManualCount', String(readNumMeta(map, 'batchManualCount', 0) + 1))
    }
    if (isException) {
      stmtSetMeta.run('exceptionCount', String(readNumMeta(map, 'exceptionCount', 0) + 1))
    }
    if (inputTokens > 0) {
      stmtSetMeta.run('totalInputTokens', String(readNumMeta(map, 'totalInputTokens', 0) + inputTokens))
    }
    if (outputTokens > 0) {
      stmtSetMeta.run('totalOutputTokens', String(readNumMeta(map, 'totalOutputTokens', 0) + outputTokens))
    }
    if (costUsd > 0) {
      stmtSetMeta.run('totalCostUsd', String(readNumMeta(map, 'totalCostUsd', 0) + costUsd))
    }

    if (metaPatch?.runSeq != null) {
      stmtSetMeta.run('runSeq', String(Math.max(readNumMeta(map, 'runSeq', 0), metaPatch.runSeq)))
    }
    if (metaPatch?.currentBatchLabel !== undefined) {
      stmtSetMeta.run('currentBatchLabel', metaPatch.currentBatchLabel ?? '')
    }
    if (metaPatch?.startedAt != null) {
      stmtSetMeta.run('startedAt', String(metaPatch.startedAt))
    }

    if (result.sourceColumnLabel && result.sourceColumnLabel !== cachedSourceLabel) {
      cachedSourceLabel = result.sourceColumnLabel
      stmtSetMeta.run('sourceColumnLabel', cachedSourceLabel)
    }
    if (result.targetColumnLabel && result.targetColumnLabel !== cachedTargetLabel) {
      cachedTargetLabel = result.targetColumnLabel
      stmtSetMeta.run('targetColumnLabel', cachedTargetLabel)
    }

    let idChanged = false
    for (const f of result.identity ?? []) {
      if (f?.key && !identityKeySet.has(f.key)) {
        identityKeySet.add(f.key)
        discoveredIdentity.push({ key: f.key, label: f.label || f.key })
        idChanged = true
      }
    }
    if (idChanged) {
      stmtSetMeta.run('discoveredIdentity', JSON.stringify(discoveredIdentity))
    }

    let cmpChanged = false
    for (const c of result.comparisons ?? []) {
      if (c?.key && !comparisonKeySet.has(c.key)) {
        comparisonKeySet.add(c.key)
        discoveredComparison.push({ key: c.key, label: c.label || c.key })
        cmpChanged = true
      }
    }
    if (cmpChanged) {
      stmtSetMeta.run('discoveredComparison', JSON.stringify(discoveredComparison))
    }

    return {
      seq: Number(info.lastInsertRowid),
      id: result.id,
      batchLabel: batchLabel || null,
      source,
      verdict,
      isException: Boolean(isException),
      sku,
      asin,
      brand,
      brandRes,
      modelRes,
      packRes,
      upcRes,
      titleRes,
      imageRes,
      reason,
      identitySummary: idSummary,
      inputTokens,
      outputTokens,
      costUsd,
      createdAt,
    }
  }

  function appendRow(result, metaPatch) {
    if (!isValidQcResult(result)) {
      throw new Error('Invalid QcResult payload')
    }
    db.exec('BEGIN IMMEDIATE')
    try {
      const summary = insertRowInternal(result, metaPatch)
      db.exec('COMMIT')
      return { summary, stats: getStats() }
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  function startNewBatch({ runSeq, currentBatchLabel, startedAt }) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const total = readNumMeta(readMetaMap(), 'totalCount', 0)
      stmtSetMeta.run('batchOrigin', String(total))
      stmtSetMeta.run('batchPassCount', '0')
      stmtSetMeta.run('batchFailCount', '0')
      stmtSetMeta.run('batchManualCount', '0')
      if (runSeq != null) stmtSetMeta.run('runSeq', String(runSeq))
      if (currentBatchLabel !== undefined) stmtSetMeta.run('currentBatchLabel', currentBatchLabel ?? '')
      if (startedAt != null) stmtSetMeta.run('startedAt', String(startedAt))
      db.exec('COMMIT')
      return getStats()
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  function getPage({ page = 1, pageSize = 25, order = 'desc', filter = 'all' } = {}) {
    const safeSize = Math.max(1, Math.min(500, Number(pageSize) || 25))
    const safePage = Math.max(1, Number(page) || 1)
    const where = filterWhereClause(filter)
    const dir = order === 'asc' ? 'ASC' : 'DESC'
    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM qc_results ${where}`).get()
    const totalItems = Number(countRow?.cnt ?? 0)
    const offset = (safePage - 1) * safeSize
    const rows = db
      .prepare(
        `SELECT seq, id, batch_label, source, verdict, is_exception, sku, asin, brand,
                brand_res, model_res, pack_res, upc_res, title_res, image_res,
                reason, identity_summary, input_tokens, output_tokens, cost_usd, created_at
         FROM qc_results ${where} ORDER BY seq ${dir} LIMIT ? OFFSET ?`,
      )
      .all(safeSize, offset)

    return {
      items: rows.map(buildRowSummaryFromDbRow),
      totalItems,
    }
  }

  function getDetail(id) {
    if (typeof id !== 'string' || !id) return null
    const row = stmtGetDetail.get(id)
    if (!row?.detail_gzip) return null
    const json = gunzipSync(Buffer.from(row.detail_gzip)).toString('utf8')
    return JSON.parse(json)
  }

  function getPreviewDetails({ filter = 'all', limit = 10, order = 'desc' } = {}) {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 10))
    const where = filterWhereClause(filter)
    const dir = order === 'asc' ? 'ASC' : 'DESC'
    const rows = db
      .prepare(
        `SELECT d.detail_gzip
         FROM qc_results r
         JOIN qc_result_details d ON d.id = r.id
         ${where}
         ORDER BY r.seq ${dir}
         LIMIT ?`,
      )
      .all(safeLimit)

    return rows.map((row) => JSON.parse(gunzipSync(Buffer.from(row.detail_gzip)).toString('utf8')))
  }

  function* iterateDetails({ filter = 'all', batchSize = 500 } = {}) {
    const safeBatch = Math.max(50, Math.min(2000, Number(batchSize) || 500))
    const where = filterWhereClause(filter)
    const andPrefix = where ? `${where} AND r.seq > ?` : 'WHERE r.seq > ?'
    const stmt = db.prepare(
      `SELECT r.seq, d.detail_gzip
       FROM qc_results r
       JOIN qc_result_details d ON d.id = r.id
       ${andPrefix}
       ORDER BY r.seq ASC
       LIMIT ?`,
    )
    let lastSeq = 0
    while (true) {
      const rows = stmt.all(lastSeq, safeBatch)
      if (rows.length === 0) break
      const chunk = new Array(rows.length)
      for (let i = 0; i < rows.length; i++) {
        chunk[i] = JSON.parse(gunzipSync(Buffer.from(rows[i].detail_gzip)).toString('utf8'))
        lastSeq = rows[i].seq
      }
      yield chunk
      if (rows.length < safeBatch) break
    }
  }

  function clearResults() {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(`DELETE FROM qc_result_details; DELETE FROM qc_results;`)
      const resets = [
        ['runSeq', '0'],
        ['currentBatchLabel', ''],
        ['startedAt', ''],
        ['batchOrigin', '0'],
        ['totalCount', '0'],
        ['passCount', '0'],
        ['failCount', '0'],
        ['manualCount', '0'],
        ['exceptionCount', '0'],
        ['batchPassCount', '0'],
        ['batchFailCount', '0'],
        ['batchManualCount', '0'],
        ['totalInputTokens', '0'],
        ['totalOutputTokens', '0'],
        ['totalCostUsd', '0'],
        ['sourceColumnLabel', 'Vendor'],
        ['targetColumnLabel', 'Amazon'],
        ['discoveredIdentity', '[]'],
        ['discoveredComparison', '[]'],
      ]
      for (const [k, v] of resets) {
        stmtSetMeta.run(k, v)
      }
      resetSchemaCache()
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  function appendLogs(entries) {
    if (!Array.isArray(entries) || entries.length === 0) return 0
    db.exec('BEGIN IMMEDIATE')
    try {
      let inserted = 0
      for (const entry of entries) {
        if (!entry || typeof entry.message !== 'string' || !entry.message.trim()) continue
        stmtInsertLog.run(
          String(entry.id ?? `log-${Date.now()}-${inserted}`),
          Number(entry.at) || Date.now(),
          String(entry.category || 'INFO').trim().toUpperCase() || 'INFO',
          entry.message.trim(),
          entry.detail ? String(entry.detail).trim() : null,
          entry.batchLabel ? String(entry.batchLabel).trim() : null,
        )
        inserted++
      }
      db.exec('COMMIT')
      return inserted
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  function buildLogWhere(category, search) {
    const clauses = []
    const params = []
    if (category && typeof category === 'string') {
      clauses.push('category = ?')
      params.push(category)
    }
    const q = typeof search === 'string' ? search.trim().toLowerCase() : ''
    if (q) {
      const like = `%${q}%`
      clauses.push(
        `(LOWER(category) LIKE ? OR LOWER(message) LIKE ? OR LOWER(COALESCE(detail,'')) LIKE ? OR LOWER(COALESCE(batch_label,'')) LIKE ?)`,
      )
      params.push(like, like, like, like)
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
    return { where, params }
  }

  function getLogsPage({ page = 1, pageSize = 50, category = null, search = '' } = {}) {
    const safeSize = Math.max(1, Math.min(500, Number(pageSize) || 50))
    const safePage = Math.max(1, Number(page) || 1)
    const { where, params } = buildLogWhere(category, search)
    const totalAllRow = db.prepare(`SELECT COUNT(*) AS cnt FROM qc_logs`).get()
    const totalAll = Number(totalAllRow?.cnt ?? 0)
    const totalFilteredRow = db.prepare(`SELECT COUNT(*) AS cnt FROM qc_logs ${where}`).get(...params)
    const totalItems = Number(totalFilteredRow?.cnt ?? 0)
    const offset = (safePage - 1) * safeSize
    const items = db
      .prepare(
        `SELECT id, at, category, message, detail, batch_label AS batchLabel
         FROM qc_logs ${where} ORDER BY seq ASC LIMIT ? OFFSET ?`,
      )
      .all(...params, safeSize, offset)
      .map((r) => ({
        id: r.id,
        at: r.at,
        category: r.category,
        message: r.message,
        detail: r.detail ?? undefined,
        batchLabel: r.batchLabel ?? undefined,
      }))

    const countRows = db.prepare(`SELECT category, COUNT(*) AS cnt FROM qc_logs GROUP BY category`).all()
    const categoryCounts = {}
    const extras = []
    for (const r of countRows) {
      categoryCounts[r.category] = Number(r.cnt ?? 0)
      if (!DEFAULT_LOG_CATEGORIES.includes(r.category)) {
        extras.push(r.category)
      }
    }
    extras.sort()

    return {
      items,
      totalItems,
      totalAll,
      categoryCounts,
      categories: [...DEFAULT_LOG_CATEGORIES, ...extras],
    }
  }

  function getFilteredLogs({ category = null, search = '', limit = 20000 } = {}) {
    const safeLimit = Math.max(1, Math.min(50000, Number(limit) || 20000))
    const { where, params } = buildLogWhere(category, search)
    return db
      .prepare(
        `SELECT id, at, category, message, detail, batch_label AS batchLabel
         FROM qc_logs ${where} ORDER BY seq ASC LIMIT ?`,
      )
      .all(...params, safeLimit)
      .map((r) => ({
        id: r.id,
        at: r.at,
        category: r.category,
        message: r.message,
        detail: r.detail ?? undefined,
        batchLabel: r.batchLabel ?? undefined,
      }))
  }

  function clearLogs() {
    db.exec('DELETE FROM qc_logs')
  }

  function migrateLegacyJsonIfNeeded() {
    if (!legacyJsonPath || !fs.existsSync(legacyJsonPath)) return
    const existing = db.prepare(`SELECT COUNT(*) AS cnt FROM qc_results`).get()
    if (Number(existing?.cnt ?? 0) > 0) return

    try {
      const raw = fs.readFileSync(legacyJsonPath, 'utf8')
      const parsed = JSON.parse(raw)
      const list = Array.isArray(parsed?.completed) ? parsed.completed : []
      if (list.length > 0) {
        db.exec('BEGIN IMMEDIATE')
        try {
          for (const row of list) {
            if (isValidQcResult(row)) {
              insertRowInternal(row, {
                runSeq: parsed.runSeq,
                currentBatchLabel: parsed.currentBatchLabel ?? null,
                startedAt: parsed.startedAt ?? null,
              })
            }
          }
          const total = readNumMeta(readMetaMap(), 'totalCount', 0)
          stmtSetMeta.run('batchOrigin', String(total))
          db.exec('COMMIT')
        } catch (err) {
          db.exec('ROLLBACK')
          throw err
        }
      }
      fs.renameSync(legacyJsonPath, `${legacyJsonPath}.migrated.bak`)
    } catch (err) {
      console.error('[qcLiveOutputDb] Legacy JSON migration failed:', err)
    }
  }

  migrateLegacyJsonIfNeeded()

  function close() {
    db.close()
  }

  return {
    appendRow,
    startNewBatch,
    getStats,
    getPage,
    getDetail,
    getPreviewDetails,
    iterateDetails,
    clearResults,
    appendLogs,
    getLogsPage,
    getFilteredLogs,
    clearLogs,
    close,
  }
}

let defaultDbInstance = null

export async function getDefaultQcLiveOutputDb() {
  if (defaultDbInstance) return defaultDbInstance
  const { app } = await import('electron')
  const userData = app.getPath('userData')
  defaultDbInstance = createQcLiveOutputDb({
    dbPath: path.join(userData, 'qc-live-output.sqlite'),
    legacyJsonPath: path.join(userData, 'qc-live-output.json'),
  })
  return defaultDbInstance
}

export function closeDefaultQcLiveOutputDb() {
  if (defaultDbInstance) {
    try {
      defaultDbInstance.close()
    } catch {
      // ignore close errors during shutdown
    }
    defaultDbInstance = null
  }
}
