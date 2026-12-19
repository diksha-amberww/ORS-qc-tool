import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  logQcProcessRowFailure,
  vendorLoginLineToAppendLog,
} from '../services/qc/qcPipelineLogging.ts'
import type { AppendLogInput } from '../types/log.ts'

describe('vendorLoginLineToAppendLog', () => {
  it('maps SUCCESS lines to LOGIN SUCCESSFUL', () => {
    const entry = vendorLoginLineToAppendLog(
      '[12:34:56.789] SUCCESS — Signed in — email visible',
    )
    assert.equal(entry?.category, 'LOGIN SUCCESSFUL')
    assert.equal(entry?.message, 'Signed in')
    assert.equal(entry?.detail, 'email visible')
  })

  it('maps FAILED lines to ERROR', () => {
    const entry = vendorLoginLineToAppendLog('[12:00:00.000] FAILED — Sign in timeout')
    assert.equal(entry?.category, 'ERROR')
    assert.match(entry?.message ?? '', /Sign in timeout/)
  })

  it('maps WAITING lines to INFO', () => {
    const entry = vendorLoginLineToAppendLog('[12:00:00.000] WAITING — Opening portal')
    assert.equal(entry?.category, 'INFO')
  })
})

describe('logQcProcessRowFailure', () => {
  it('uses amazon-specific message for amazon phase', () => {
    const entries: AppendLogInput[] = []
    logQcProcessRowFailure(
      (input) => entries.push(input),
      { ok: false, phase: 'amazon', error: 'HTTP 403', kind: 'credentials' },
      { part_sku: '593-13904', asin: 'B000TEST01' },
      { batchLabel: 'QC-001', rowProgress: '2/10' },
    )
    assert.equal(entries.length, 1)
    assert.equal(entries[0].category, 'ERROR')
    assert.match(entries[0].message, /Amazon catalog/)
    assert.match(entries[0].message, /593-13904/)
  })
})