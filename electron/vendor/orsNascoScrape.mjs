/**
 * ORS NASCO product pages: GET https://www.orsnasco.com/product/<SKU>
 * and read the product JSON plus the Specs tab from the returned HTML.
 */

import { resolveVendorPackSize } from './packSizeEngine/index.mjs'

const PRODUCT_URL_PREFIX = 'https://www.orsnasco.com/product/'

function clean(value) {
  if (typeof value === 'string') return value.trim()
  if (value == null) return ''
  return String(value).trim()
}

function decodeHtml(value) {
  return clean(value)
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
}

function stripTags(value) {
  return decodeHtml(clean(value).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function orsNascoProductUrl(sku) {
  const slug = clean(sku).replace(/\//g, '_')
  return `${PRODUCT_URL_PREFIX}${encodeURIComponent(slug)}`
}

/** Map product-page HTTP failures. 400/404/4xx client errors are non-retryable, not a dead session. */
export function classifyOrsNascoProductHttpError(status, pageUrl) {
  const error = `Product page ${pageUrl} returned HTTP ${status}.`
  if (status === 400) {
    return { ok: false, kind: 'bad_request', error }
  }
  if (status === 401 || status === 403) {
    return { ok: false, kind: 'authentication', error }
  }
  if (status === 429) {
    return { ok: false, kind: 'blocked', error }
  }
  if (status >= 400 && status < 500) {
    return { ok: false, kind: 'not_found', error }
  }
  return { ok: false, kind: 'network', error }
}

/**
 * "Standard Pack: <number> <unit1> / <unit2>".
 * Pack size is the number before unit1. Units are stored as written.
 * @param {string} raw
 */
export function parseStandardPack(raw) {
  const standardPack = clean(raw)
  const empty = { packSize: '', pack_unit: '', per_unit: '', standardPack, packNeedsReview: true }
  if (!standardPack) return empty

  const body = standardPack.replace(/\s+/g, ' ').replace(/^standard\s+pack\s*:\s*/i, '').trim()
  const match = body.match(
    /^(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s+([A-Za-z][A-Za-z0-9]*)\s*\/\s*([A-Za-z][A-Za-z0-9]*)$/,
  )
  if (!match) return { ...empty, standardPack }

  return {
    packSize: `${match[1].replace(/,/g, '')}${match[2] || ''}`,
    pack_unit: match[3],
    per_unit: match[4],
    standardPack,
    packNeedsReview: false,
  }
}

function visibleUpcFromHtml(html) {
  const match = html.match(
    /UPC CODE<\/span>\s*<span class="cv-attribute__value">([\s\S]*?)<\/span>/i,
  )
  if (!match) return ''
  return decodeHtml(match[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, '')
}

function standardPackFromHtml(html) {
  const match = html.match(/<span[^>]*class="[^"]*\bcp-standardpack\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i)
  if (!match) return ''
  return decodeHtml(match[1].replace(/<[^>]+>/g, ' '))
}

/**
 * Same text the product page writes into Standard Pack:
 * Number(unitConversion) + ' ' + wholeUnit + ' / ' + unitSellForPrice.
 * @param {object | null | undefined} price
 */
export function standardPackTextFromPrice(price) {
  if (!price || typeof price !== 'object') return ''
  const sellUnit = clean(price.unitSellForPrice)
  const wholeUnit = clean(price.wholeUnit)
  const conversions = Array.isArray(price.unitConversions) ? price.unitConversions : []
  const conversion = conversions.find(
    (row) => clean(row?.units).toLowerCase() === sellUnit.toLowerCase(),
  )
  const factor = Number(conversion?.unitConversion)
  if (!wholeUnit || !sellUnit || !Number.isFinite(factor) || factor === 0) return ''
  return `${factor} ${wholeUnit} / ${sellUnit}`
}

/**
 * @param {string} html
 * @param {string} requestedSku
 * @returns {{ ok: true, extract: object } | { ok: false, kind: string, error: string }}
 */
export function parseOrsNascoProductHtml(html, requestedSku, price) {
  const sku = clean(requestedSku)
  if (!sku) {
    return { ok: false, kind: 'parse', error: 'SKU is missing.' }
  }
  if (typeof html !== 'string' || !html.trim()) {
    return { ok: false, kind: 'parse', error: `Product page for ${sku} was empty.` }
  }

  const script = html.match(/<script[^>]*\bid=["']product["'][^>]*>([\s\S]*?)<\/script>/i)
  if (!script) {
    return {
      ok: false,
      kind: 'parse',
      error: `Product record was not in the page HTML for ${sku}.`,
    }
  }

  let product
  try {
    product = JSON.parse(script[1])
  } catch {
    return { ok: false, kind: 'parse', error: `Product record JSON could not be parsed for ${sku}.` }
  }
  if (!product || typeof product !== 'object') {
    return { ok: false, kind: 'parse', error: `Product record JSON could not be parsed for ${sku}.` }
  }

  const code = clean(product.code)
  if (code !== sku) {
    return {
      ok: false,
      kind: 'parse',
      error: `Product code ${code || '(blank)'} does not match requested SKU ${sku}.`,
    }
  }

  const specifications = {}
  const specPattern = /<span class="cv-specs__name">([\s\S]*?)<\/span>\s*<span class="cv-specs__value">([\s\S]*?)<\/span>/gi
  for (const match of html.matchAll(specPattern)) {
    const name = decodeHtml(match[1])
    const value = decodeHtml(match[2])
    if (name && value) specifications[name] = value
  }

  const breadcrumbs = []
  const crumbPattern = /<a href="\/category\/[^"]*" class="c-breadcrumb">([\s\S]*?)<\/a>/gi
  for (const match of html.matchAll(crumbPattern)) {
    const crumb = decodeHtml(match[1])
    if (crumb) breadcrumbs.push(crumb)
  }

  const images = Array.isArray(product.images) ? product.images : []
  const firstImage = images.find((image) => clean(image?.url))
  const imageUrl = clean(product.largeImage) || clean(product.mediumImage) || clean(firstImage?.url)
  const manufacturerPartNumber = clean(product.manufacturerProductCode)
  const unitPrice = Number(product.unitPrice)
  const priceUsd = Number.isFinite(unitPrice) ? unitPrice : null
  const description = stripTags(product.description)
  const rawUpc = clean(product.upcCode)
  const visibleUpc = visibleUpcFromHtml(html)
  const upc = /^\d+$/.test(visibleUpc) ? visibleUpc : rawUpc
  const renderedPack = standardPackFromHtml(html)
  const pack = parseStandardPack(renderedPack || standardPackTextFromPrice(price))
  const specificationsText = Object.entries(specifications)
    .map(([name, value]) => `${name}: ${value}`)
    .join('; ')
  const titleText = clean(product.name)
  const unitOfMeasure = clean(product.unitSell)
  const resolvedPack = resolveVendorPackSize({
    standardPack: pack.standardPack,
    pack_unit: pack.pack_unit,
    per_unit: pack.per_unit,
    unitOfMeasure,
    specifications: specificationsText,
    title: titleText,
    description,
    price,
  })

  return {
    ok: true,
    extract: {
      source: 'vendor_website',
      sku: code,
      title: titleText,
      brand: clean(product.manufacturerCode),
      line: '',
      modelNumber: manufacturerPartNumber,
      packSize: resolvedPack.packSize,
      upc,
      imageUrl,
      pageUrl: orsNascoProductUrl(code),
      rawAttributes: {
        manufacturerPartNumber,
        description,
        unitOfMeasure,
        vendorCode: clean(product.vendorCode),
        priceUsd,
        breadcrumbs: breadcrumbs.join(' > '),
        specifications: specificationsText,
        rawUpc,
        standardPack: pack.standardPack,
        pack_unit: pack.pack_unit,
        per_unit: pack.per_unit,
        packNeedsReview: false,
        packSizeConfidence: resolvedPack.confidence,
        packSizeMethod: resolvedPack.method,
        packUnitCategory: resolvedPack.unitCategory,
      },
    },
  }
}

/**
 * @param {import('./vendorScrapeTypes.mjs').VendorScrapeContext} ctx
 */
export async function orsNascoScrapeListing(ctx) {
  const row = ctx?.row ?? {}
  const emit = ctx?.emit
  const batchLabel = ctx?.batchLabel
  const sku = clean(row.part_sku) || clean(row.sku)
  if (!sku) {
    emit?.({
      category: 'ERROR',
      message: 'ORS NASCO scrape failed',
      detail: 'SKU is missing',
      batchLabel,
    })
    return { ok: false, kind: 'parse', error: 'SKU is missing.' }
  }

  const pageUrl = orsNascoProductUrl(sku)
  emit?.({
    category: 'SCRAPING',
    message: `ORS NASCO scrape started — ${sku}`,
    detail: ctx?.headless === false ? 'visible browser' : 'headless',
    batchLabel,
  })

  let response
  try {
    response = await fetch(pageUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'en-US,en;q=0.9',
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Product page request failed.'
    const error = `Could not fetch ${pageUrl}. ${message}`
    emit?.({
      category: 'ERROR',
      message: `ORS NASCO scrape failed — ${sku}`,
      detail: error,
      batchLabel,
    })
    return { ok: false, kind: 'network', error }
  }

  if (!response.ok) {
    const failure = classifyOrsNascoProductHttpError(response.status, pageUrl)
    emit?.({
      category: 'ERROR',
      message: `ORS NASCO scrape failed — ${sku}`,
      detail: failure.error,
      batchLabel,
    })
    return failure
  }

  const html = await response.text()
  const price = await fetchOrsNascoPrice(sku)
  const parsed = parseOrsNascoProductHtml(html, sku, price)
  if (!parsed.ok) {
    emit?.({
      category: 'ERROR',
      message: `ORS NASCO scrape failed — ${sku}`,
      detail: parsed.error,
      batchLabel,
    })
    return parsed
  }
  emit?.({
    category: 'SCRAPING',
    message: `ORS NASCO scrape completed — ${sku}`,
    detail: pageUrl,
    batchLabel,
  })
  return parsed
}

async function fetchOrsNascoPrice(sku) {
  const url = `https://www.orsnasco.com/api/user/product/pricesByCodes?productCodes=${encodeURIComponent(sku)}&quantity=1&commerceRequest=true`
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        accept: 'application/json',
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    })
    if (!response.ok) return null
    const body = await response.json()
    const rows = Array.isArray(body?.data) ? body.data : []
    return rows.find((row) => clean(row?.code) === sku) ?? null
  } catch {
    return null
  }
}
