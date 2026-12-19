import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeAmazonListing } from './normalizeAmazonListing.mjs'

const MARKETPLACE = 'ATVPDKIKX0DER'

function catalogJson(overrides = {}) {
  const { attributes = {}, itemName, ...rest } = overrides
  return {
    summaries: [
      {
        marketplaceId: MARKETPLACE,
        itemName: itemName ?? 'Default Title',
        brand: 'Test Brand',
        status: 'BUYABLE',
      },
    ],
    images: [],
    identifiers: [],
    attributes,
    ...rest,
  }
}

function attr(value) {
  return [{ marketplace_id: MARKETPLACE, value }]
}

test('volume-only title defaults outer pack to 1', () => {
  const extract = normalizeAmazonListing(
    'B0TEST00001',
    MARKETPLACE,
    catalogJson({ itemName: 'Dawn Dishwashing Liquid, 38 fl oz' }),
  )
  assert.equal(extract.packSize, '1')
})

test('size field Pack of 2 yields pack 2', () => {
  const extract = normalizeAmazonListing(
    'B0TEST00002',
    MARKETPLACE,
    catalogJson({
      itemName: 'Lysol Disinfectant Spray',
      attributes: {
        size: attr('12.5 Ounce (Pack of 2)'),
        item_package_quantity: attr('1'),
        number_of_items: attr('2'),
      },
    }),
  )
  assert.equal(extract.packSize, '2')
})

test('inner piece count in catalog does not become outer pack', () => {
  const extract = normalizeAmazonListing(
    'B0TEST00003',
    MARKETPLACE,
    catalogJson({
      itemName: 'BAND-AID Bandages, Flexible Fabric, 100 Count',
      attributes: {
        number_of_items: attr('100'),
        item_package_quantity: attr('1'),
      },
    }),
  )
  assert.equal(extract.packSize, '1')
})

test('twin pack in title yields pack 2', () => {
  const extract = normalizeAmazonListing(
    'B0TEST00004',
    MARKETPLACE,
    catalogJson({
      itemName: 'Tide Pods, 42 Count, Twin Pack',
      attributes: {
        item_package_quantity: attr('1'),
      },
    }),
  )
  assert.equal(extract.packSize, '2')
})

test('exposes pack extraction metadata on rawAttributes', () => {
  const extract = normalizeAmazonListing(
    'B0TEST00005',
    MARKETPLACE,
    catalogJson({ itemName: 'Dawn Dishwashing Liquid, 38 fl oz, 2 Pack' }),
  )
  assert.equal(extract.packSize, '2')
  assert.ok(typeof extract.rawAttributes.packSizeConfidence === 'number')
  assert.ok(String(extract.rawAttributes.packSizeMethods ?? '').length > 0)
  assert.ok(String(extract.rawAttributes.packSizeEngineVersion ?? '').includes('universal'))
})

test('collects distinct altModelNumbers from SP-API model and part_number attributes', () => {
  const extract = normalizeAmazonListing(
    'B0000224A2',
    MARKETPLACE,
    catalogJson({
      itemName: 'Milwaukee 48-25-4621 Bit',
      attributes: {
        model_number: attr('GIDDS2-288401'),
        part_number: attr('48-25-4621'),
        model_name: attr('....'),
      },
    }),
  )
  assert.equal(extract.modelNumber, 'GIDDS2-288401')
  assert.deepEqual(extract.rawAttributes.altModelNumbers, ['GIDDS2-288401', '48-25-4621'])
})