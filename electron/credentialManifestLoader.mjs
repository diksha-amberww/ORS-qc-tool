import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let cached = null

export function loadCredentialManifest() {
  if (cached) return cached
  const manifestPath = path.join(__dirname, '../src/config/credentialManifest.json')
  const raw = fs.readFileSync(manifestPath, 'utf8')
  cached = JSON.parse(raw)
  return cached
}

export function buildCredentialRegistry(manifest) {
  const groups = {}
  const allKeys = new Set()
  const secretKeys = new Set()

  for (const group of manifest.groups) {
    const fieldKeys = group.fields.map((f) => f.storageKey)
    const uiFieldKeys = group.fields
      .filter((f) => f.uiHidden !== true)
      .map((f) => f.storageKey)
    const groupSecrets = group.fields
      .filter((f) => f.secret || f.kind === 'secret' || f.kind === 'password')
      .map((f) => f.storageKey)

    const labelByKey = {}
    for (const field of group.fields) {
      labelByKey[field.storageKey] = field.label || field.storageKey
    }

    groups[group.id] = {
      fieldKeys,
      /** Keys Forget may remove — excludes uiHidden so stored backend keys stay. */
      clearKeys: uiFieldKeys,
      secretKeys: groupSecrets,
      labelByKey,
      testHandler: group.testHandler,
      testConfig: group.testConfig ?? {},
      requiredKeys: group.fields.filter((f) => f.required !== false).map((f) => f.storageKey),
    }

    for (const key of fieldKeys) allKeys.add(key)
    for (const key of groupSecrets) secretKeys.add(key)
  }

  return { groups, allKeys: [...allKeys], secretKeys: [...secretKeys] }
}
