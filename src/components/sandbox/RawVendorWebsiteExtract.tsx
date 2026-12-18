import { memo } from 'react'
import { RawExtractPanel } from './RawExtractPanel'

const COMPARE_FIELDS = [
  ['sku', 'sku'],
  ['title', 'title'],
  ['brandName', 'brand'],
  ['modelNumber', 'modelNumber'],
  ['packSize', 'packSize'],
  ['upc', 'upc'],
  ['image', 'imageUrl'],
] as const

function vendorCompareView(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const row = data as Record<string, unknown>
  if (row.source !== 'vendor_website') return data
  return Object.fromEntries(
    COMPARE_FIELDS.map(([label, key]) => [label, typeof row[key] === 'string' ? row[key] : '']),
  )
}

export type RawVendorWebsiteExtractProps = {
  data: unknown
  sku?: string
  maxHeight?: number | { xs?: number; md?: number; lg?: number }
  emptyMessage?: string
}

/** Complete raw payload fetched from the vendor website source. */
export const RawVendorWebsiteExtract = memo(function RawVendorWebsiteExtract({
  data,
  sku,
  maxHeight,
  emptyMessage = 'No vendor scrape data',
}: RawVendorWebsiteExtractProps) {
  return (
    <RawExtractPanel
      title="RAW VENDOR WEBSITE EXTRACT"
      subtitle={sku ? `Vendor source · ${sku}` : 'Vendor website product source'}
      data={vendorCompareView(data)}
      emptyMessage={emptyMessage}
      maxHeight={maxHeight}
    />
  )
})
