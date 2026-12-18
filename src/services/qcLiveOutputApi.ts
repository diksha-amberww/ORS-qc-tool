import type { QcResult } from '../types/qc'
import { isElectronDesktop } from '../utils/electronBridge'

const FALLBACK_STORAGE_KEY = 'grand_qc_live_output'

export type LiveOutputSnapshot = {
  version: number
  completed: QcResult[]
  runSeq: number
  currentBatchLabel: string | null
  startedAt: number | null
  savedAt: number
}

export type LiveOutputLoadResult = {
  ok: true
  snapshot: LiveOutputSnapshot | null
}

export type LiveOutputSaveResult = { ok: true } | { ok: false; error: string }

function hasElectronLiveOutputBridge(): boolean {
  return isElectronDesktop() && Boolean(window.electronAPI?.qcLiveOutput)
}

function isQcResult(value: unknown): value is QcResult {
  if (!value || typeof value !== 'object') return false
  const row = value as QcResult
  return (
    typeof row.id === 'string' &&
    Array.isArray(row.identity) &&
    Array.isArray(row.comparisons) &&
    (row.verdict === 'PASS' || row.verdict === 'FAIL' || row.verdict === 'MANUAL_REVIEW')
  )
}

function normalizeSnapshot(raw: unknown): LiveOutputSnapshot | null {
  if (!raw || typeof raw !== 'object') return null
  const parsed = raw as Partial<LiveOutputSnapshot>
  if (!Array.isArray(parsed.completed)) return null
  const completed = parsed.completed.filter(isQcResult)
  return {
    version: 1,
    completed,
    runSeq: typeof parsed.runSeq === 'number' && Number.isFinite(parsed.runSeq) ? parsed.runSeq : 0,
    currentBatchLabel:
      typeof parsed.currentBatchLabel === 'string' ? parsed.currentBatchLabel : null,
    startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : null,
    savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
  }
}

function loadFallbackSnapshot(): LiveOutputSnapshot | null {
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY)
    if (!raw) return null
    return normalizeSnapshot(JSON.parse(raw))
  } catch {
    return null
  }
}

function saveFallbackSnapshot(snapshot: Omit<LiveOutputSnapshot, 'version' | 'savedAt'>): void {
  const payload: LiveOutputSnapshot = {
    version: 1,
    completed: snapshot.completed,
    runSeq: snapshot.runSeq,
    currentBatchLabel: snapshot.currentBatchLabel,
    startedAt: snapshot.startedAt,
    savedAt: Date.now(),
  }
  localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(payload))
}

function clearFallbackSnapshot(): void {
  localStorage.removeItem(FALLBACK_STORAGE_KEY)
}

export async function loadLiveOutputHistory(): Promise<LiveOutputLoadResult> {
  if (hasElectronLiveOutputBridge()) {
    const result = await window.electronAPI!.qcLiveOutput!.get()
    return {
      ok: true,
      snapshot: normalizeSnapshot(result.snapshot),
    }
  }
  return { ok: true, snapshot: loadFallbackSnapshot() }
}

export async function saveLiveOutputHistory(payload: {
  completed: QcResult[]
  runSeq: number
  currentBatchLabel: string | null
  startedAt: number | null
}): Promise<LiveOutputSaveResult> {
  if (hasElectronLiveOutputBridge()) {
    return window.electronAPI!.qcLiveOutput!.save(payload)
  }
  try {
    saveFallbackSnapshot(payload)
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save Live Output.',
    }
  }
}

export async function clearLiveOutputHistory(): Promise<LiveOutputSaveResult> {
  if (hasElectronLiveOutputBridge()) {
    return window.electronAPI!.qcLiveOutput!.clear()
  }
  try {
    clearFallbackSnapshot()
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to clear Live Output.',
    }
  }
}
