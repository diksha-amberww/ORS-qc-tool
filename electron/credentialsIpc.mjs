import { ipcMain } from 'electron'
import { loadCredentialManifest, buildCredentialRegistry } from './credentialManifestLoader.mjs'
import { formatCredentialTestLine, runCredentialTestHandler } from './credentialTestRegistry.mjs'
import {
  clearCredentialFields,
  CredentialDecryptError,
  encryptionAvailable,
  getDecryptedValues,
  getFieldStatus,
  getNonSecretDisplayValuesForGroups,
  saveCredentialFields,
} from './credentialsStore.mjs'

const manifest = loadCredentialManifest()
const registry = buildCredentialRegistry(manifest)

function groupMeta(groupId) {
  return registry.groups[groupId]
}

function fieldLabel(meta, key) {
  return meta.labelByKey?.[key] || key
}

/**
 * Merge stored values with this save. Secrets the user is replacing are not decrypted,
 * so a dead ciphertext cannot block a new password from being written.
 * @param {ReturnType<typeof groupMeta>} meta
 * @param {Record<string, string>} updates
 */
async function mergeForSave(meta, updates) {
  const keep = meta.fieldKeys.filter((key) => updates[key] === undefined)
  const read = await getDecryptedValues(keep, { tolerateUnreadable: true })
  if (read.unreadableKeys.length > 0) {
    const labels = read.unreadableKeys.map((key) => fieldLabel(meta, key)).join(', ')
    return {
      ok: false,
      error: `Saved ${labels} can no longer be read. Enter ${read.unreadableKeys.length === 1 ? 'it' : 'them'} again, then save.`,
    }
  }
  const merged = { ...read.values, ...updates }
  const missing = meta.requiredKeys.filter((k) => !String(merged[k] ?? '').trim())
  if (missing.length > 0) {
    return { ok: false, error: 'Fill all required fields before saving.' }
  }
  return { ok: true, merged }
}

export function registerCredentialsIpc() {
  ipcMain.handle('credentials:encryptionAvailable', async () => encryptionAvailable())

  ipcMain.handle('credentials:getStatus', async () => {
    const fields = await getFieldStatus(registry.allKeys)
    const groups = {}
    for (const [groupId, meta] of Object.entries(registry.groups)) {
      groups[groupId] = {}
      for (const key of meta.fieldKeys) {
        groups[groupId][key] = fields[key] ?? { configured: false }
      }
    }
    return { groups, storage: 'electron-env', encryptionAvailable: await encryptionAvailable() }
  })

  ipcMain.handle('credentials:getDisplayValues', async () => {
    const groups = await getNonSecretDisplayValuesForGroups(registry.groups)
    return { groups }
  })

  ipcMain.handle('credentials:save', async (_event, payload) => {
    const groupId = payload?.groupId ?? payload?.vendorId
    const values = payload?.values
    if (!groupId || typeof values !== 'object' || values === null) {
      return { ok: false, error: 'Invalid save payload.' }
    }
    const meta = groupMeta(groupId)
    if (!meta) {
      return { ok: false, error: 'Unknown credential group.' }
    }

    const allowed = new Set(meta.fieldKeys)
    const updates = {}
    for (const [key, value] of Object.entries(values)) {
      if (!allowed.has(key)) continue
      if (typeof value !== 'string') continue
      if (value === '') continue
      updates[key] = value
    }

    if (Object.keys(updates).length === 0) {
      return { ok: false, error: 'Enter at least one value to save.' }
    }

    try {
      const mergedResult = await mergeForSave(meta, updates)
      if (!mergedResult.ok) return mergedResult
      await saveCredentialFields(updates, meta.secretKeys)
      return { ok: true }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save credentials.'
      return { ok: false, error: message }
    }
  })

  ipcMain.handle('credentials:saveAll', async (_event, payload) => {
    const items = payload?.items
    if (!Array.isArray(items)) {
      return { ok: false, savedGroupIds: [], errors: [{ groupId: '', error: 'Invalid payload.' }] }
    }

    const savedGroupIds = []
    const errors = []

    for (const item of items) {
      const groupId = item?.groupId
      const values = item?.values
      if (!groupId || typeof values !== 'object') continue

      const meta = groupMeta(groupId)
      if (!meta) {
        errors.push({ groupId: String(groupId), error: 'Unknown credential group.' })
        continue
      }

      const allowed = new Set(meta.fieldKeys)
      const updates = {}
      for (const [key, value] of Object.entries(values)) {
        if (!allowed.has(key)) continue
        if (typeof value !== 'string' || value === '') continue
        updates[key] = value
      }

      if (Object.keys(updates).length === 0) continue

      try {
        const mergedResult = await mergeForSave(meta, updates)
        if (!mergedResult.ok) {
          errors.push({ groupId, error: mergedResult.error ?? 'Fill all required fields before saving.' })
          continue
        }
        await saveCredentialFields(updates, meta.secretKeys)
        savedGroupIds.push(groupId)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Save failed.'
        errors.push({ groupId, error: message })
      }
    }

    return {
      ok: errors.length === 0,
      savedGroupIds,
      errors,
    }
  })

  ipcMain.handle('credentials:clear', async (_event, payload) => {
    const groupId = payload?.groupId
    const meta = groupMeta(groupId)
    if (!meta) {
      return { ok: false, error: 'Unknown credential group.' }
    }
    try {
      await clearCredentialFields(meta.clearKeys ?? meta.fieldKeys)
      return { ok: true }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to clear credentials.'
      return { ok: false, error: message }
    }
  })

  ipcMain.handle('credentials:test', async (event, payload) => {
    const groupId = payload?.groupId ?? payload?.vendorId
    const meta = groupMeta(groupId)
    if (!meta) {
      return { ok: false, message: 'Unknown credential group.', log: [] }
    }

    const liveSteps = meta.testHandler === 'amazon_sp_api' || meta.testHandler === 'anthropic_api'
    const emit = (line) => {
      if (!liveSteps) return
      const sender = event.sender
      if (sender && !sender.isDestroyed()) {
        sender.send('credentials:testLog', { groupId, line })
      }
    }

    try {
      const values = await getDecryptedValues(meta.fieldKeys)
      const missing = meta.requiredKeys.filter((k) => !String(values[k] ?? '').trim())
      if (missing.length > 0) {
        const labels = missing.map((key) => fieldLabel(meta, key)).join(', ')
        const line = liveSteps
          ? formatCredentialTestLine('FAILED', 'Saved credentials', `Missing ${labels}`)
          : 'One or more required values are not stored yet.'
        if (liveSteps) emit(line)
        return {
          ok: false,
          message: 'Save required credentials before testing.',
          log: [line],
        }
      }
      return await runCredentialTestHandler(meta.testHandler, values, meta.testConfig, emit)
    } catch (err) {
      const message =
        err instanceof CredentialDecryptError
          ? `Saved ${fieldLabel(meta, err.key)} can no longer be read. Enter it again, then save.`
          : err instanceof Error
            ? err.message
            : 'Test failed.'
      const line = liveSteps ? formatCredentialTestLine('FAILED', 'Credential test', message) : message
      if (liveSteps) emit(line)
      return { ok: false, message, log: [line] }
    }
  })
}
