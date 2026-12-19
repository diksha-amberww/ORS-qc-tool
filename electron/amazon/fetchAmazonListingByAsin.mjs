import { getDecryptedValues } from '../credentialsStore.mjs'
import { fetchLwaAccessToken } from './lwaToken.mjs'
import { normalizeAmazonListing } from './normalizeAmazonListing.mjs'
import {
  DEFAULT_MARKETPLACE_ID,
  SP_API_HOST,
  SP_API_LWA_KEYS,
} from './spApiCredentialKeys.mjs'

const ASIN_RE = /^B[0-9A-Z]{9}$/i

/**
 * @param {string} asin
 * @param {{ emit?: (input: import('../qc/qcLogEmitter.mjs').QcPipelineLogInput) => void, batchLabel?: string, sku?: string }} [logContext]
 * @returns {Promise<{ ok: true, extract: import('./normalizeAmazonListing.mjs').AmazonListingExtract } | { ok: false, kind: string, error: string }>}
 */
export async function fetchAmazonListingByAsin(asin, logContext = {}) {
  const { emit, batchLabel, sku } = logContext
  const normalizedAsin = String(asin ?? '').trim().toUpperCase()
  const skuLabel = sku?.trim() || 'SKU-UNKNOWN'

  if (!ASIN_RE.test(normalizedAsin)) {
    const error = `Invalid ASIN: ${asin}`
    emit?.({
      category: 'ERROR',
      message: `Amazon catalog load failed — ${skuLabel}`,
      detail: error,
      batchLabel,
    })
    return { ok: false, kind: 'parse', error }
  }

  emit?.({
    category: 'SCRAPING',
    message: `Amazon SP-API catalog load started — ${skuLabel}`,
    detail: normalizedAsin,
    batchLabel,
  })

  const values = await getDecryptedValues([...SP_API_LWA_KEYS, 'SP_API_MARKETPLACE_ID'])
  const marketplaceId = values.SP_API_MARKETPLACE_ID?.trim() || DEFAULT_MARKETPLACE_ID

  const lwa = await fetchLwaAccessToken({
    clientId: values.SP_API_CLIENT_ID,
    clientSecret: values.SP_API_CLIENT_SECRET,
    refreshToken: values.SP_API_REFRESH_TOKEN,
  })
  if (!lwa.ok) {
    emit?.({
      category: 'ERROR',
      message: `Amazon catalog load failed — ${skuLabel}`,
      detail: lwa.error,
      batchLabel,
    })
    return { ok: false, kind: 'credentials', error: lwa.error }
  }

  const query = new URLSearchParams({
    marketplaceIds: marketplaceId,
    includedData: 'summaries,images,attributes,identifiers',
  }).toString()

  const path = `/catalog/2022-04-01/items/${encodeURIComponent(normalizedAsin)}`
  const url = `https://${SP_API_HOST}${path}?${query}`

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'x-amz-access-token': lwa.accessToken,
      'user-agent': 'GrandQcTool/1.0 (Language=Node)',
    },
  })
  const text = await res.text()

  if (!res.ok) {
    let detail = text.slice(0, 240)
    try {
      const json = JSON.parse(text)
      detail = json?.errors?.[0]?.message ?? json?.message ?? detail
    } catch {
      /* use raw snippet */
    }
    const error = `Amazon catalog request failed (HTTP ${res.status}): ${detail}`
    emit?.({
      category: 'ERROR',
      message: `Amazon catalog load failed — ${skuLabel}`,
      detail: error,
      batchLabel,
    })
    return {
      ok: false,
      kind: res.status === 403 || res.status === 401 ? 'credentials' : 'network',
      error,
    }
  }

  let catalogJson
  try {
    catalogJson = JSON.parse(text)
  } catch {
    const error = 'Amazon catalog response was not valid JSON.'
    emit?.({
      category: 'ERROR',
      message: `Amazon catalog load failed — ${skuLabel}`,
      detail: error,
      batchLabel,
    })
    return { ok: false, kind: 'parse', error }
  }

  const extract = normalizeAmazonListing(normalizedAsin, marketplaceId, catalogJson)
  emit?.({
    category: 'SCRAPING',
    message: `Amazon SP-API catalog loaded — ${skuLabel}`,
    detail: normalizedAsin,
    batchLabel,
  })
  return { ok: true, extract }
}