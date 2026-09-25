import type { InputFieldDef } from '../data/inputFields'
import { normalizeHeader } from '../data/inputFields'

export type InputRow = Record<string, string>

const ASIN_RE = /^B[0-9A-Z]{9}$/i
const UPC_RE = /^\d{8,14}$/

function splitLine(line: string): string[] {
  return line.split(/\t|,/).map((p) => p.trim())
}

function tryMapHeader(cells: string[], fields: InputFieldDef[]): Record<string, number> | null {
  const indexByNorm = new Map<string, number>()
  cells.forEach((cell, i) => {
    const key = normalizeHeader(cell)
    if (key) indexByNorm.set(key, i)
  })

  const mapping: Record<string, number> = {}
  for (const field of fields) {
    const idx = indexByNorm.get(normalizeHeader(field.label))
    if (idx === undefined) return null
    mapping[field.id] = idx
  }
  return mapping
}

export function parseDelimitedText(
  raw: string,
  fields: InputFieldDef[],
): { rows: InputRow[]; errors: string[] } {
  const errors: string[] = []
  if (fields.length === 0) {
    return { rows: [], errors: ['No input fields selected. Save at least one field first.'] }
  }

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  if (lines.length === 0) {
    return { rows: [], errors: ['No data rows found'] }
  }

  const expectedLabels = fields.map((f) => f.label).join(' | ')
  let startIndex = 0
  let columnMap = tryMapHeader(splitLine(lines[0]), fields)

  if (columnMap) {
    startIndex = 1
    if (lines.length === 1) {
      return { rows: [], errors: ['Header row found but no data rows'] }
    }
  } else {
    columnMap = Object.fromEntries(fields.map((f, i) => [f.id, i]))
  }

  const rows: InputRow[] = []
  for (let i = startIndex; i < lines.length; i++) {
    const rowNum = i - startIndex + 1
    const parts = splitLine(lines[i])
    const maxIdx = Math.max(...Object.values(columnMap))

    if (parts.length <= maxIdx) {
      errors.push(
        `Row ${rowNum}: expected columns (${expectedLabels}), found ${parts.length} value(s)`,
      )
      continue
    }

    const row: InputRow = {}
    for (const field of fields) {
      row[field.id] = parts[columnMap[field.id]] ?? ''
    }
    rows.push(row)
  }

  return { rows, errors }
}

export function validateRows(rows: InputRow[], fields: InputFieldDef[]): string[] {
  const errors: string[] = []
  if (fields.length === 0) {
    return ['No input fields selected. Save at least one field first.']
  }
  if (rows.length === 0) {
    return ['No valid data rows to validate']
  }

  const uniqueField = fields.find((f) => f.id === 'part_sku') ?? fields[0]
  const seen = new Set<string>()

  rows.forEach((row, index) => {
    const rowNum = index + 1
    for (const field of fields) {
      const value = (row[field.id] ?? '').trim()
      if (!value) {
        errors.push(`Row ${rowNum}: ${field.label} is empty`)
        continue
      }
      if (field.kind === 'asin' && !ASIN_RE.test(value)) {
        errors.push(`Row ${rowNum}: ${field.label} must match B + 9 alphanumeric characters`)
      }
      if (field.kind === 'upc' && !UPC_RE.test(value)) {
        errors.push(`Row ${rowNum}: ${field.label} must be 8–14 digits`)
      }
    }

    const key = (row[uniqueField.id] ?? '').trim()
    if (key) {
      if (seen.has(key)) {
        errors.push(`Row ${rowNum}: duplicate ${uniqueField.label} "${key}"`)
      }
      seen.add(key)
    }
  })

  return errors
}

export function buildPastePlaceholder(fields: InputFieldDef[]): string {
  return fields.map((f) => f.label.replace(/\s+/g, '_')).join('\t')
}

export function buildSamplePaste(fields: InputFieldDef[]): string {
  const samples: Record<string, string[]> = {
    part_sku: ['SKU-A1', 'SKU-B2', 'SKU-C3'],
    asin: ['B08AB1CD2E', 'B08AB1CD2F', 'B08AB1CD30'],
    brand: ['Acme', 'Acme', 'Nova'],
    line: ['Pro', 'Lite', 'Pro'],
    upc: ['012345678905', '012345678912', '012345678929'],
  }
  return [0, 1, 2]
    .map((i) => fields.map((f) => samples[f.id]?.[i] ?? `VAL${i + 1}`).join('\t'))
    .join('\n')
}
