import { describe, expect, it } from 'vitest';
import type { TableName } from '../src/lib/types.ts';
import { validateDataset } from '../src/lib/validate.ts';
import { fixture, price } from './helpers.ts';

const check = (extra: Parameters<typeof fixture>[0], level = 'error') =>
  validateDataset(fixture(extra), '2026-12-01').filter((i) => i.level === level).map((i) => `${i.id}: ${i.message}`);
const ev = (r: object) => ({ id: 'ev-9', groupBuyId: 'gb-a', name: 'Round 9', ...r });

describe('validation', () => {
  it('accepts a valid dataset', () => {
    expect(validateDataset(fixture({ pricing: [price({})] }))).toEqual([]);
  });
  const errors: [string, TableName, object[], RegExp][] = [
    ['duplicate IDs', 'groupBuys', [{ id: 'gb-a', name: 'Other' }], /Duplicate ID/],
    ['broken relationships', 'pricing', [price({ eventId: 'ev-none' })], /refers to "ev-none"/],
    ['impossible dates', 'events', [ev({ actualStart: '2026-02-30' })], /real date/],
    ['negative prices', 'pricing', [price({ price: -1 })], /cannot be negative/],
    ['negative fees', 'events', [ev({ shippingFeeStructure: 'per_order', shippingFeeAmount: -5 })], /cannot be negative/],
    ['zero strength', 'pricing', [price({ strength: 0 })], /greater than 0/],
    ['fractional kits', 'pricing', [price({ vialsPerKit: 2.5 })], /whole number/],
    ['zero-vial kits', 'pricing', [price({ vialsPerKit: 0 })], /at least 1/],
    ['per-gram prices for another quantity', 'pricing', [price({ pricingBasis: 'per_gram', vialsPerKit: null })], /strength of 1 g/],
    ['per-gram prices with a kit size', 'pricing', [price({ pricingBasis: 'per_gram', strength: 1, strengthUnit: 'g' })], /has no kit/],
    ['missing required fields', 'events', [ev({ name: null })], /Event name is required/],
    ['reversed schedules', 'events', [ev({ scheduledStart: '2026-05-05', scheduledEnd: '2026-05-01' })], /before scheduled start/],
    ['completion before closing', 'events', [ev({ actualEnd: '2026-05-05', completionDate: '2026-05-01' })], /before the event closed/],
    ['amounts on unknown fees', 'events', [ev({ adminFeeAmount: 5 })], /structure is unknown/],
    ['duplicate prices', 'pricing', [price({}), price({ id: 'pr-2' })], /Duplicate of pr-1/],
    ['peptides that differ by case', 'peptides', [{ id: 'pep-2', name: 'RETATRUTIDE' }], /already used by "Retatrutide"/],
    ['peptides named by an abbreviation', 'peptides', [{ id: 'pep-2', name: 'Reta' }], /already used/],
    ['revisions in another event', 'pricing', [price({}), price({ id: 'pr-2', eventId: 'ev-2', revisionType: 'price_change', revisionOf: 'pr-1' })], /same event/],
    ['revisions with no parent', 'pricing', [price({ revisionType: 'correction' })], /Choose which earlier record/],
    ['revision loops', 'pricing', [price({ revisionType: 'price_change', revisionOf: 'pr-2' }), price({ id: 'pr-2', price: 1, revisionType: 'price_change', revisionOf: 'pr-1' })], /loops back/],
    ['script links', 'testingRecords', [{ id: 'tr-1', eventId: 'ev-1', testingTypeId: 'tt-mp', reportUrl: 'javascript:alert(1)' }], /full link/],
    ['email addresses', 'groupBuys', [{ id: 'gb-b', name: 'B Group', notes: 'write to someone@example.com' }], /email address/],
    ['unknown fields', 'groupBuys', [{ id: 'gb-b', name: 'B Group', phone: '1' }], /Unknown field/],
  ];
  it.each(errors)('rejects %s', (_, table, rows, message) => {
    expect(check({ [table]: rows }).join('\n')).toMatch(message);
  });
  it('warns about likely typos but not about different compounds', () => {
    expect(check({ peptides: [{ id: 'pep-2', name: 'Retatrutdie' }] }, 'warning').join()).toMatch(/spelled almost like/);
    expect(check({ peptides: [{ id: 'pep-2', name: 'BPC-157' }, { id: 'pep-3', name: 'BPC-158' }] }, 'warning')).toEqual([]);
  });
  it('warns when a strength unit does not fit the peptide', () => {
    expect(check({ pricing: [price({ peptideId: 'pep-hcg' })] }, 'warning').join()).toMatch(/No conversion is applied/);
  });
});
