import fs from 'node:fs/promises'
import path from 'node:path'
import { app } from 'electron'

const STORE_FILE = 'qc-live-output.json'
const STORE_VERSION = 1

function storePath() {
  return path.join(app.getPath('userData'), STORE_FILE)
}

/**
 * @typedef {{
 *   version: number,
 *   completed: unknown[],
 *   runSeq: number,
 *   currentBatchLabel: string | null,
 *   startedAt: number | null,
 *   savedAt: number,
 * }} LiveOutputSnapshot
 */

/** @returns {Promise<LiveOutputSnapshot | null>} */
export async function loadLiveOutputSnapshot() {
  try {
    const raw = await fs.readFile(storePath(), 'utf8')
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    if (!Array.isArray(parsed.completed)) return null
    return {
      version: STORE_VERSION,
      completed: parsed.completed,
      runSeq: typeof parsed.runSeq === 'number' && Number.isFinite(parsed.runSeq) ? parsed.runSeq : 0,
      currentBatchLabel:
        typeof parsed.currentBatchLabel === 'string' ? parsed.currentBatchLabel : null,
      startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : null,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    }
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      return null
    }
    console.error('[qcLiveOutput] Failed to load snapshot:', err)
    return null
  }
}

/**
 * @param {{
 *   completed: unknown[],
 *   runSeq?: number,
 *   currentBatchLabel?: string | null,
 *   startedAt?: number | null,
 * }} payload
 */
export async function saveLiveOutputSnapshot(payload) {
  const snapshot = {
    version: STORE_VERSION,
    completed: Array.isArray(payload.completed) ? payload.completed : [],
    runSeq: typeof payload.runSeq === 'number' && Number.isFinite(payload.runSeq) ? payload.runSeq : 0,
    currentBatchLabel:
      typeof payload.currentBatchLabel === 'string' ? payload.currentBatchLabel : null,
    startedAt: typeof payload.startedAt === 'number' ? payload.startedAt : null,
    savedAt: Date.now(),
  }
  const file = storePath()
  const tmp = `${file}.tmp`
  await fs.writeFile(tmp, JSON.stringify(snapshot), 'utf8')
  await fs.rename(tmp, file)
  return { ok: true }
}

export async function clearLiveOutputSnapshot() {
  try {
    await fs.unlink(storePath())
  } catch (err) {
    if (!(err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT')) {
      console.error('[qcLiveOutput] Failed to clear snapshot:', err)
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to clear Live Output.' }
    }
  }
  return { ok: true }
}
