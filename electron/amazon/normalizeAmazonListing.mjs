import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const require = createRequire(import.meta.url)
const packEngine = require(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '../../ResearchData/universalAmazonPackSizeEngine.js'),
)

/**
 * @param {string} asin
 * @param {string} marketplaceId
 * @param {unknown} catalogJson
 */
export function normalizeAmazonListing(asin, marketplaceId, catalogJson) {
  const listingUrl = `https://www.amazon.com/dp/${encodeURIComponent(asin)}`
  const root = catalogJson && typeof catalogJson === 'object' ? catalogJson : {}

  const summaries = Array.isArray(root.summaries) ? root.summaries : []
  const summary = summaries.find((s) => s?.marketplaceId === marketplaceId) ?? summaries[0] ?? {}

  const title = pickString(summary.itemName) || pickString(summary.brand) || asin
  const brand = pickString(summary.brand) || '—'

  const images = Array.isArray(root.images) ? root.images : []
  const imageBlock = images.find((i) => i?.marketplaceId === marketplaceId) ?? images[0]
  const imageList = imageBlock?.images ?? []
  const mainImage = imageList.find((img) => img?.variant === 'MAIN') ?? imageList[0]
  const imageUrl = pickString(mainImage?.link) || ''

  const identifiers = Array.isArray(root.identifiers) ? root.identifiers : []
  const idBlock = identifiers.find((i) => i?.marketplaceId === marketplaceId) ?? identifiers[0]
  const idList = idBlock?.identifiers ?? []
  const upc =
    pickIdentifier(idList, 'UPC') ||
    pickIdentifier(idList, 'EAN') ||
    pickIdentifier(idList, 'GTIN') ||
    '—'

  const attributes = root.attributes && typeof root.attributes === 'object' ? root.attributes : {}
  const modelNumber = pickAttribute(attributes, ['model_number', 'part_number', 'manufacturer_part_number'])
  const altModelNumbers = collectAttributeValues(attributes, [
    'model_number',
    'part_number',
    'manufacturer_part_number',
    'model_name',
  ])
  const packAnalysis = extractPackSizeFromCatalog({ asin, title, brand, attributes })
  const packSize = packAnalysis.packSize
  const priceUsd = pickPriceUsd(attributes, summary)

  return {
    source: 'amazon',
    asin,
    title,
    brand,
    modelNumber: modelNumber || '—',
    packSize,
    upc,
    imageUrl,
    listingUrl,
    marketplace: marketplaceId,
    rawAttributes: {
      marketplaceId,
      listingStatus: pickString(summary.status) || 'Unknown',
      priceUsd,
      altModelNumbers,
      packSizeConfidence: packAnalysis.confidence,
      packSizeMethods: packAnalysis.methods,
      packSizeEngineVersion: packAnalysis.engineVersion,
      spApi: root,
    },
  }
}

/**
 * Flatten SP-API attribute nodes and run the ResearchData pack-size engine.
 * @param {{ asin: string, title: string, brand: string, attributes: object }} catalogFields
 */
function extractPackSizeFromCatalog({ asin, title, brand, attributes }) {
  const size = pickAttribute(attributes, ['size'])
  const itemPackageQty = pickAttribute(attributes, ['item_package_quantity'])
  const numberOfItems = pickAttribute(attributes, ['number_of_items'])
  const unitCount = pickAttribute(attributes, ['unit_count'])

  const packageQuantity = parsePositiveInt(itemPackageQty)
  const numberOfItemsNum = parsePositiveInt(numberOfItems)

  const analysis = packEngine.analyzeAmazonListing({
    success: true,
    asin,
    title,
    brand: brand === '—' ? '' : brand,
    size: size || null,
    packageQuantity,
    numberOfItems: numberOfItemsNum,
    unitCount: unitCount || null,
    specs: {
      item_package_quantity: itemPackageQty || null,
      number_of_items: numberOfItems || null,
      unit_count: unitCount || null,
      size: size || null,
    },
  })

  const summary = analysis.summary ?? {}
  const amazon = analysis.amazon ?? {}

  return {
    packSize: String(summary.packSize ?? 1),
    confidence: summary.confidence ?? 0,
    methods: Array.isArray(summary.methods) ? summary.methods.join(',') : '',
    engineVersion: amazon.engineVersion ?? packEngine.ENGINE_VERSION ?? '',
  }
}

function parsePositiveInt(value) {
  if (value == null || value === '') return null
  const n = Number.parseInt(String(value), 10)
  return Number.isFinite(n) && n >= 1 ? n : null
}

function pickPriceUsd(attributes, summary) {
  const fromAttr = pickAttribute(attributes, ['list_price', 'buying_price', 'our_price'])
  if (fromAttr) {
    const n = Number.parseFloat(fromAttr.replace(/[^0-9.-]+/g, ''))
    if (Number.isFinite(n)) return n
  }
  return 0
}

function pickString(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  return trimmed
}

function pickIdentifier(list, type) {
  if (!Array.isArray(list)) return ''
  const found = list.find((entry) => entry?.identifierType === type)
  return pickString(found?.identifier)
}

function isPlaceholderModelValue(value) {
  const cleaned = String(value ?? '').trim().toLowerCase()
  if (!cleaned) return true
  if (cleaned === '—' || cleaned === '---' || cleaned === 'n/a' || cleaned === 'na') return true
  return !/[a-z0-9]/i.test(cleaned)
}

function collectAttributeValues(attributes, keys) {
  const out = []
  const seen = new Set()
  for (const key of keys) {
    const val = pickAttribute(attributes, [key])
    if (isPlaceholderModelValue(val)) continue
    if (seen.has(val)) continue
    seen.add(val)
    out.push(val)
  }
  return out
}

export function pickAttribute(attributes, keys) {
  for (const key of keys) {
    const node = attributes[key]
    if (!node) continue
    if (Array.isArray(node) && node[0]?.value != null) {
      return String(node[0].value).trim()
    }
    if (typeof node === 'string') return node.trim()
  }
  return ''
}