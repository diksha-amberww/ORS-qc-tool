export type InputRow = {
  referenceId: string
  vendorSku: string
  amazonAsin: string
}

const ASIN_RE = /^B[0-9A-Z]{9}$/

export function parseDelimitedText(raw: string): { rows: InputRow[]; errors: string[] } {
  const errors: string[] = []
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  const rows: InputRow[] = []
  lines.forEach((line, index) => {
    const rowNum = index + 1
    const parts = line.split(/\t|,/).map((p) => p.trim())
    if (parts.length < 3) {
      errors.push(`Row ${rowNum}: expected 3 columns (Reference ID, Vendor SKU, Amazon ASIN)`)
      return
    }
    const [referenceId, vendorSku, amazonAsin] = parts
    rows.push({ referenceId, vendorSku, amazonAsin })
  })
  return { rows, errors }
}

export function validateRows(rows: InputRow[]): string[] {
  const errors: string[] = []
  const seenRefs = new Set<string>()

  rows.forEach((row, index) => {
    const rowNum = index + 1
    if (!row.referenceId) errors.push(`Row ${rowNum}: Reference ID is empty`)
    if (!row.vendorSku) errors.push(`Row ${rowNum}: Vendor SKU is empty`)
    if (!ASIN_RE.test(row.amazonAsin)) {
      errors.push(`Row ${rowNum}: Amazon ASIN must match B + 9 alphanumeric characters`)
    }
    if (row.referenceId) {
      if (seenRefs.has(row.referenceId)) {
        errors.push(`Row ${rowNum}: duplicate Reference ID "${row.referenceId}"`)
      }
      seenRefs.add(row.referenceId)
    }
  })

  return errors
}
