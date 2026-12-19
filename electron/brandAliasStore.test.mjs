import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { loadBrandAliasPairs, saveBrandAliasPairs } from './brandAliasStore.mjs'

test('brand alias store round-trips vendor and Amazon pairs', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ors-brand-aliases-'))
  const file = path.join(dir, 'brand-aliases.json')
  await saveBrandAliasPairs(
    [{ vendorBrand: 'Bosch Power Tools', amazonBrand: 'Bosch', id: 'ba_1' }],
    file,
  )
  const loaded = await loadBrandAliasPairs(file)
  assert.deepEqual(loaded, [{ vendorBrand: 'Bosch Power Tools', amazonBrand: 'Bosch' }])
})

test('missing brand alias store returns an empty list', async () => {
  const file = path.join(os.tmpdir(), `ors-missing-aliases-${Date.now()}.json`)
  assert.deepEqual(await loadBrandAliasPairs(file), [])
})
