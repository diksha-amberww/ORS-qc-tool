function pickSku(row) {
  const sku = row?.part_sku || row?.sku
  if (typeof sku === 'string' && sku.trim()) return sku.trim()
  return 'SKU-UNKNOWN'
}

export function emptyVendorListingExtract(sku, error, kind) {
  const code = String(sku ?? '').trim() || 'SKU-UNKNOWN'
  return {
    source: 'vendor_website',
    sku: code,
    title: '',
    brand: '',
    line: '',
    modelNumber: '',
    packSize: '',
    upc: '',
    imageUrl: '',
    pageUrl: `https://www.orsnasco.com/product/${encodeURIComponent(code.replace(/\//g, '_'))}`,
    rawAttributes: {
      scrapeError: error,
      scrapeKind: kind ?? 'unknown',
      listingFound: false,
    },
  }
}

export function vendorScrapeFailurePayload(row, error, kind, amazonExtract) {
  return {
    ok: false,
    phase: 'vendor',
    error,
    kind,
    amazonExtract: amazonExtract ?? null,
    vendorExtract: emptyVendorListingExtract(pickSku(row), error, kind),
  }
}
