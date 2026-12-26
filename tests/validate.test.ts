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
    ['a kit size source without a kit size', 'pricing', [price({ vialsPerKit: null, kitSizeSource: 'assumed' })], /cannot be marked as stated or assumed/],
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
    ['price changes from another vendor', 'pricing', [price({ vendorId: 'vn-one' }), price({ id: 'pr-2', vendorId: 'vn-two', price: 1, revisionType: 'price_change', revisionOf: 'pr-1' })], /same vendor/],
    ['price changes that add a vendor', 'pricing', [price({}), price({ id: 'pr-2', vendorId: 'vn-two', price: 1, revisionType: 'price_change', revisionOf: 'pr-1' })], /earlier record \(pr-1\) first/],
    ['unknown vendors', 'pricing', [price({ vendorId: 'vn-none' })], /not in vendors/],
    ['vendors named by an alias', 'vendors', [{ id: 'vn-3', name: 'v1' }], /already used by "Vendor One"/],
    ['purity over 100%', 'pricing', [price({ purityGuarantee: 'guaranteed', purityMinPercent: 101 })], /cannot be more than 100/],
    ['limits without a guarantee', 'pricing', [price({ dimerMaxPercent: 2 })], /"HGH dimer guarantee" is not marked/],
    ['limits on a guarantee that is not offered', 'pricing', [price({ massGuarantee: 'not_offered', massMinPercent: 95 })], /not marked as guaranteed/],
    ['endotoxin limits without a unit', 'pricing', [price({ endotoxinGuarantee: 'guaranteed', endotoxinLimit: 5 })], /per vial or per mg/],
    ['endotoxin limits per vial on raw powder', 'pricing', [price({ pricingBasis: 'per_gram', strength: 1, strengthUnit: 'g', vialsPerKit: null, endotoxinGuarantee: 'guaranteed', endotoxinLimit: 5, endotoxinUnit: 'EU/vial' })], /no vials/],
    ['negative variance vials', 'events', [ev({ testingCovered: ['tt-mp'], announcedVarianceVials: { 'tt-mp': -1 } })], /not negative/],
    ['fractional variance vials', 'testingRecords', [{ id: 'tr-1', eventId: 'ev-1', testingTypeId: 'tt-mp', varianceVials: 1.5 }], /whole number/],
    ['empty variance vial lists', 'events', [ev({ testingCovered: ['tt-mp'], announcedVarianceVials: {} })], /Leave it blank/],
    ['variance vials for a test that is not covered', 'events', [ev({ testingCovered: ['tt-mp'], announcedVarianceVials: { 'tt-endo': 2 } })], /"Endotoxins", which is not listed/],
    ['variance vials for a test that does not exist', 'events', [ev({ testingCovered: ['tt-mp'], announcedVarianceVials: { 'tt-none': 2 } })], /refers to "tt-none"/],
    ['script links', 'testingRecords', [{ id: 'tr-1', eventId: 'ev-1', testingTypeId: 'tt-mp', reportUrl: 'javascript:alert(1)' }], /full link/],
    ['email addresses', 'groupBuys', [{ id: 'gb-b', name: 'B Group', notes: 'write to someone@example.com' }], /email address/],
    ['unknown fields', 'groupBuys', [{ id: 'gb-b', name: 'B Group', phone: '1' }], /Unknown field/],
  ];
  it.each(errors)('rejects %s', (_, table, rows, message) => {
    expect(check({ [table]: rows }).join('\n')).toMatch(message);
  });
  it('accepts one product from two vendors, and asks when a vendor is missing', () => {
    const both = [price({ vendorId: 'vn-one' }), price({ id: 'pr-2', vendorId: 'vn-two' })];
    expect(validateDataset(fixture({ pricing: both }), '2026-12-01')).toEqual([]);
    expect(check({ pricing: [price({}), price({ id: 'pr-2', vendorId: 'vn-two' })] }, 'warning').join()).toMatch(/one of them has no vendor/);
  });
  it('accepts guarantees with and without a limit', () => {
    expect(validateDataset(fixture({ pricing: [price({ massGuarantee: 'guaranteed', purityGuarantee: 'guaranteed', purityMinPercent: 99, endotoxinGuarantee: 'guaranteed', endotoxinLimit: 0.5, endotoxinUnit: 'EU/mg', reshipGuarantee: 'not_offered' })] }), '2026-12-01')).toEqual([]);
  });
  it('warns about fractions entered as percentages and guarantees lost in a revision', () => {
    const sure = { purityGuarantee: 'guaranteed', purityMinPercent: 0.99 };
    expect(check({ pricing: [price(sure)] }, 'warning').join()).toMatch(/not 0.99/);
    expect(check({ pricing: [price({ ...sure, purityMinPercent: 99 }), price({ id: 'pr-2', price: 1, revisionType: 'price_change', revisionOf: 'pr-1' })] }, 'warning').join()).toMatch(/unknown here: Purity/);
  });
  it('warns about likely typos but not about different compounds', () => {
    expect(check({ peptides: [{ id: 'pep-2', name: 'Retatrutdie' }] }, 'warning').join()).toMatch(/spelled almost like/);
    expect(check({ peptides: [{ id: 'pep-2', name: 'BPC-157' }, { id: 'pep-3', name: 'BPC-158' }] }, 'warning')).toEqual([]);
  });
  it('asks whether a kit size was stated or assumed', () => {
    expect(check({ pricing: [price({ kitSizeSource: null })] }, 'warning').join()).toMatch(/states the kit size/);
    expect(check({ pricing: [price({ kitSizeSource: 'assumed' })] }, 'warning')).toEqual([]);
  });

  it('warns when a strength unit does not fit the peptide', () => {
    expect(check({ pricing: [price({ peptideId: 'pep-hcg' })] }, 'warning').join()).toMatch(/No conversion is applied/);
  });
});

describe('contacts, event links and flyers', () => {
  const errorsFor = (extra: Parameters<typeof fixture>[0]) => validateDataset(fixture(extra)).filter((i) => i.level === 'error').map((i) => i.field);
  const org = (r: Record<string, unknown>) => ({ groupBuys: [{ id: 'gb-b', name: 'Beta Group', ...r }] });
  const event = (r: Record<string, unknown>) => ({ events: [{ id: 'ev-3', groupBuyId: 'gb-a', name: 'Round 3', ...r }] });
  it('accepts full links and flyer file names', () => {
    expect(errorsFor(org({ organizer: 'beta_host', website: 'https://example.com', telegram: 'https://t.me/example', discord: 'https://discord.gg/example' }))).toEqual([]);
    expect(errorsFor(event({ link: 'https://example.com/3', flyers: ['round-3.webp', 'round-3-prices.png'] }))).toEqual([]);
  });
  it('rejects handles in link fields and unsafe links', () => {
    expect(errorsFor(org({ telegram: '@example', discord: 'javascript:alert(1)' }))).toEqual(['telegram', 'discord']);
    expect(errorsFor(event({ link: 'example.com' }))).toEqual(['link']);
  });
  it.each(['../secret.png', 'Round 3.png', 'round-3.svg', 'https://example.com/a.png'])('rejects the flyer name %s', (f) => {
    expect(errorsFor(event({ flyers: [f] }))).toEqual(['flyers']);
  });
});
