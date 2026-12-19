import fs from 'node:fs/promises'
import path from 'node:path'

const STORE_FILE = 'brand-aliases.json'
let cachedDefaultPairs = null

async function defaultStorePath() {
  const { app } = await import('electron')
  return path.join(app.getPath('userData'), STORE_FILE)
}

function normalizePair(row) {
  if (!row || typeof row !== 'object') return null
  const vendorBrand = String(row.vendorBrand ?? row.brand ?? '').trim()
  const amazonBrand = String(row.amazonBrand ?? row.company ?? '').trim()
  if (!vendorBrand || !amazonBrand) return null
  return { vendorBrand, amazonBrand }
}

export function normalizeBrandAliasPairs(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  const seen = new Set()
  for (const item of raw) {
    const pair = normalizePair(item)
    if (!pair) continue
    const key = `${pair.vendorBrand.toLowerCase()}\0${pair.amazonBrand.toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(pair)
  }
  return out
}

export async function loadBrandAliasPairs(filePath) {
  if (!filePath && cachedDefaultPairs !== null) {
    return cachedDefaultPairs
  }
  const target = filePath ?? (await defaultStorePath())
  try {
    const raw = await fs.readFile(target, 'utf8')
    const parsed = JSON.parse(raw)
    const rows = Array.isArray(parsed) ? parsed : parsed?.pairs
    const normalized = normalizeBrandAliasPairs(rows)
    if (!filePath) cachedDefaultPairs = normalized
    return normalized
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      if (!filePath) cachedDefaultPairs = []
      return []
    }
    return []
  }
}

export async function saveBrandAliasPairs(pairs, filePath) {
  const target = filePath ?? (await defaultStorePath())
  const normalized = normalizeBrandAliasPairs(pairs)
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, `${JSON.stringify({ pairs: normalized }, null, 2)}\n`, 'utf8')
  if (!filePath) cachedDefaultPairs = normalized
  return normalized
}
