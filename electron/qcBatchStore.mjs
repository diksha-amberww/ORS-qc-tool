const sessions = new Map()

function newSessionId() {
  return `qc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export function createBatchSession(sessionId, fieldIds, rows) {
  // Evict previous sessions so repeated 15k-row uploads never accumulate in Main RAM.
  sessions.clear()
  const session = {
    sessionId,
    fieldIds: [...fieldIds],
    rows: rows.map((row) => ({ ...row })),
    state: 'validated',
    createdAt: Date.now(),
  }
  sessions.set(sessionId, session)
  return session
}

export function getBatchSession(sessionId) {
  return sessions.get(sessionId) ?? null
}

export function getBatchRow(sessionId, rowIndex) {
  const session = sessions.get(sessionId)
  if (!session || !Array.isArray(session.rows)) return null
  return session.rows[rowIndex] ?? null
}

export function markBatchRunning(sessionId) {
  const session = sessions.get(sessionId)
  if (!session || session.state !== 'validated') return null
  session.state = 'running'
  return session
}

export function markBatchPaused(sessionId) {
  const session = sessions.get(sessionId)
  if (!session || session.state !== 'running') return null
  session.state = 'paused'
  return session
}

export function markBatchResumed(sessionId) {
  const session = sessions.get(sessionId)
  if (!session || session.state !== 'paused') return null
  session.state = 'running'
  return session
}

export function markBatchStopped(sessionId) {
  const session = sessions.get(sessionId)
  if (!session || (session.state !== 'running' && session.state !== 'paused')) return null
  session.state = 'stopped'
  return session
}

export function markBatchDone(sessionId) {
  const session = sessions.get(sessionId)
  if (!session) return
  if (session.state === 'running' || session.state === 'paused') {
    session.state = 'done'
  }
}

export function clearBatchSessions() {
  sessions.clear()
}

export { newSessionId }
