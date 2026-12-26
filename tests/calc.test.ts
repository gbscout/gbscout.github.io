import { describe, expect, it } from 'vitest';
import { daysBetween, feeInclusive, parseDate, percentChange, priceMetrics, stats, timelineMetrics, toMilligrams, totalVials } from '../src/lib/calc.ts';
import { buildDb, eventCoverage } from '../src/lib/db.ts';
import { announcedVials, kitSize } from '../src/lib/format.ts';
import type { GbEvent, PriceRecord } from '../src/lib/types.ts';
import { fixture, price, rec } from './helpers.ts';

const p = (r = {}) => rec('pricing', price(r)) as unknown as PriceRecord;
const e = (r = {}) => rec('events', { id: 'ev-1', ...r }) as unknown as GbEvent;

describe('pricing', () => {
  it('uses the whole kit for price per milligram (the example in the specification)', () => {
    expect(priceMetrics(p())).toEqual({ kitPrice: 150, vialPrice: 15, totalMg: 300, perMg: 0.5 });
  });
  it('gives the same result for a per-vial price', () => {
    expect(priceMetrics(p({ pricingBasis: 'per_vial', price: 15 }))).toEqual({ kitPrice: 150, vialPrice: 15, totalMg: 300, perMg: 0.5 });
  });
  it('does not guess an unknown kit size', () => {
    expect(priceMetrics(p({ vialsPerKit: null }))).toEqual({ kitPrice: 150, vialPrice: null, totalMg: null, perMg: null });
    expect(priceMetrics(p({ vialsPerKit: null, pricingBasis: 'per_vial', price: 15 }))).toEqual({ kitPrice: null, vialPrice: 15, totalMg: null, perMg: 0.5 });
  });
  it('prices raw powder per milligram without inventing a vial or kit', () => {
    const raw = p({ pricingBasis: 'per_gram', strength: 1, strengthUnit: 'g', vialsPerKit: null, price: 42 });
    expect(priceMetrics(raw)).toEqual({ kitPrice: null, vialPrice: null, totalMg: null, perMg: 0.042 });
    expect(feeInclusive(raw, e({ shippingFeeStructure: 'included', adminFeeStructure: 'included', testingFeeStructure: 'included' })).kitTotal).toBeNull();
  });
  it('normalizes mass units but never IU or volume', () => {
    expect(toMilligrams(500, 'mcg')).toBeCloseTo(0.5);
    expect(toMilligrams(1, 'g')).toBe(1000);
    expect(toMilligrams(5000, 'IU')).toBeNull();
    expect(toMilligrams(3, 'mL')).toBeNull();
    expect(priceMetrics(p({ strength: 5000, strengthUnit: 'IU' })).perMg).toBeNull();
  });
  it('calculates change and ignores unknown or zero baselines', () => {
    expect(percentChange(100, 90)).toBe(-10);
    expect(percentChange(null, 90)).toBeNull();
    expect(percentChange(0, 90)).toBeNull();
  });
  it('summarizes known values only', () => {
    expect(stats([1, null, 3, 10])).toEqual({ count: 3, mean: 14 / 3, median: 3, min: 1, max: 10 });
    expect(stats([4, 2]).median).toBe(3);
    expect(stats([null])).toEqual({ count: 0, mean: null, median: null, min: null, max: null });
  });
});

describe('fees', () => {
  const known = { shippingFeeStructure: 'per_order', shippingFeeAmount: 30, adminFeeStructure: 'percentage', adminFeeAmount: 10, testingFeeStructure: 'per_vial', testingFeeAmount: 0.5 };
  it('allocates each structure and reports the order-size assumption', () => {
    const r = feeInclusive(p(), e(known), 2);
    expect(r.kitTotal).toBe(150 + 15 + 15 + 5);
    expect(r.perMg).toBeCloseTo(185 / 300);
    expect(r.assumptions.join()).toContain('2 kits per order');
  });
  it('treats unknown fees as unknown, not zero', () => {
    const r = feeInclusive(p(), e({ ...known, testingFeeStructure: 'unknown', testingFeeAmount: null }));
    expect(r.kitTotal).toBeNull();
    expect(r.missing).toEqual(['testing fee']);
  });
  it('accepts included fees and documented zero fees', () => {
    const r = feeInclusive(p(), e({ shippingFeeStructure: 'included', adminFeeStructure: 'per_order', adminFeeAmount: 0, testingFeeStructure: 'included' }));
    expect(r.kitTotal).toBe(150);
    expect(r.assumptions).toEqual([]);
  });
  it('does not add fees in a different currency', () => {
    expect(feeInclusive(p(), e({ ...known, feeCurrency: 'EUR' })).kitTotal).toBeNull();
  });
});

describe('timelines', () => {
  it('counts calendar days and keeps scheduled and actual dates apart', () => {
    const t = timelineMetrics(e({ scheduledStart: '2026-02-25', scheduledEnd: '2026-03-04', actualStart: '2026-02-27', actualEnd: '2026-03-10', completionDate: '2026-04-30' }));
    expect(Object.values(t).map((m) => m.days)).toEqual([7, 11, 2, 6, 51, 62]);
  });
  it('names the missing dates', () => {
    const t = timelineMetrics(e({ actualStart: '2026-02-27' }));
    expect(t.totalTime).toMatchObject({ days: null, missing: ['completion date'] });
  });
  it('is not affected by daylight saving and rejects impossible dates', () => {
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2);
    expect(parseDate('2026-02-30')).toBeNull();
    expect(parseDate('2026-2-3')).toBeNull();
  });
});

describe('derived rows', () => {
  const db = buildDb(
    fixture({
      pricing: [
        price({}),
        price({ id: 'pr-2', price: 135, recordedDate: '2026-01-09', revisionType: 'price_change', revisionOf: 'pr-1' }),
        price({ id: 'pr-3', eventId: 'ev-2', price: 1080, recordedDate: '2026-03-01' }),
        price({ id: 'pr-4', eventId: 'ev-2', price: 108, recordedDate: '2026-03-01', revisionType: 'correction', revisionOf: 'pr-3' }),
        price({ id: 'pr-5', eventId: 'ev-2', strength: 10, price: 60, recordedDate: '2026-03-01' }),
      ],
      testingRecords: [
        { id: 'tr-1', eventId: 'ev-1', testingTypeId: 'tt-mp', status: 'Results Published', peptideId: 'pep-reta' },
        { id: 'tr-2', eventId: 'ev-1', testingTypeId: 'tt-endo', status: 'Results Published', reportUrl: 'https://example.com/x' },
      ],
    }),
  );
  const row = (id: string) => db.prices.find((r) => r.rec.id === id)!;
  it('keeps old prices, and separates price changes from corrections', () => {
    expect(row('pr-1')).toMatchObject({ corrected: false, current: false });
    expect(row('pr-3')).toMatchObject({ corrected: true, current: false });
    expect(row('pr-4')).toMatchObject({ corrected: false, current: true });
  });
  it('compares like with like and skips corrected entries', () => {
    expect(row('pr-2').change!.pct).toBeCloseTo(-10);
    expect(row('pr-4').change!.pct).toBeCloseTo(-20);
    expect(row('pr-3').change).toBeNull();
    expect(row('pr-5').change).toBeNull();
  });
  it('separates promised, reported, documented and unknown testing', () => {
    const ev = db.events.get('ev-1')!;
    expect(eventCoverage(ev, 'tt-mp').state).toBe('reported');
    expect(eventCoverage(ev, 'tt-endo')).toEqual({ state: 'documented', documented: 1, records: 1 });
    expect(eventCoverage(db.events.get('ev-2')!, 'tt-mp').state).toBe('unknown');
  });
});

describe('variance vials', () => {
  it('adds variance vials to the one standard vial', () => {
    expect([0, 1, 3].map(totalVials)).toEqual([1, 2, 4]);
    expect(announcedVials(1)).toBe('2 vials announced, including 1 variance vial');
  });
  it('gives no total when the variance vials are unknown', () => {
    expect(totalVials(null)).toBeNull();
    expect(announcedVials(undefined)).toMatch(/variance vials unknown/);
  });
});

describe('kit size labels', () => {
  it('marks an assumed size and leaves an unknown one unknown', () => {
    expect(kitSize({ vialsPerKit: 10, kitSizeSource: 'assumed' })).toBe('10 vials (assumed)');
    expect(kitSize({ vialsPerKit: 10, kitSizeSource: 'stated' })).toBe('10 vials');
    expect(kitSize({ vialsPerKit: null, kitSizeSource: null })).toBeNull();
  });
});
