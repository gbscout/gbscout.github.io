import { describe, expect, it } from 'vitest';
import { applyChanges, countChanges, findConflicts, findReferences, makeId, mergeEdits, observationChanged } from '../src/lib/changes.ts';
import { csvToRecords, parseDelimited, tableToCsv } from '../src/lib/csv.ts';
import { buildDb } from '../src/lib/db.ts';
import { FILTER_PARAMS, filterEvents, filterPrices, parseFilters } from '../src/lib/filters.ts';
import { TABLES, TABLE_NAMES, serializeTable } from '../src/lib/model.ts';
import { csvTemplate } from '../src/lib/schema.ts';
import { buildSearchIndex, search } from '../src/lib/search.ts';
import type { PriceRecord } from '../src/lib/types.ts';
import { fixture, price, rec } from './helpers.ts';

describe('CSV', () => {
  it('parses quotes, commas, line breaks and a byte order mark', () => {
    expect(parseDelimited('\uFEFFa,b\r\n"x, ""y""","1\n2"\n\n')).toEqual([['a', 'b'], ['x, "y"', '1\n2']]);
  });
  it('round-trips every table without losing unknown or none', () => {
    const ds = fixture({
      pricing: [price({ notes: '=SUM(A1)', vialsPerKit: null, pricingBasis: 'per_vial' })],
      events: [{ id: 'ev-3', groupBuyId: 'gb-a', name: 'None, documented', testingCovered: [], laboratoryIds: null }],
    });
    for (const t of TABLE_NAMES) {
      const csv = tableToCsv(t, ds[t], ds);
      const { rows, errors } = csvToRecords(t, csv, ds);
      expect(errors).toEqual([]);
      expect(rows.flatMap((r) => r.errors)).toEqual([]);
      expect(rows.map((r) => r.record)).toEqual(ds[t]);
      if (t === 'pricing') expect(csv).toContain("'=SUM(A1)");
    }
  });
  it('accepts names and abbreviations in place of IDs', () => {
    const ds = fixture();
    const { rows } = csvToRecords('pricing', 'eventId,peptideId,strength,strengthUnit,pricingBasis,price,recordedDate\nAG Round 1,reta,30,MG,Per kit,"$1,150",2026-01-01', ds);
    expect(rows[0].record).toMatchObject({ eventId: 'ev-1', peptideId: 'pep-reta', price: 1150, currency: 'USD', vialsPerKit: null });
  });
  it('rejects conversions that do not match the row', () => {
    const { rows } = csvToRecords('pricing', 'eventId,peptideId,strength,strengthUnit,pricingBasis,vialsPerKit,price,recordedDate,pricePerMilligram\nev-1,RETA,30,mg,per_kit,10,150,2026-01-01,5', fixture());
    expect(rows[0].errors[0]).toMatch(/give 0.5/);
  });
  it('reports unknown and missing columns', () => {
    expect(csvToRecords('peptides', 'nmae\nx', fixture()).errors).toHaveLength(3);
  });
  it('reads dates the way Excel saves them, month first', () => {
    const date = (d: string) => csvToRecords('groupBuys', `name,dateAdded\nX,${d}`, fixture()).rows[0].record.dateAdded;
    expect(['2026-01-31', '1/31/2026', '12/24/2026'].map(date)).toEqual(['2026-01-31', '2026-01-31', '2026-12-24']);
    // Not a real month, so it stays invalid and validation reports it.
    expect(date('31/1/2026')).toBe('2026-31-01');
    expect(date('1/31/26')).toBe('1/31/26');
  });
  it('never assumes a unit or a pricing basis', () => {
    const { errors } = csvToRecords('pricing', 'eventId,peptideId,strength,price,recordedDate\nev-1,RETA,30,150,2026-01-01', fixture());
    expect(errors).toEqual(['Required column "strengthUnit" is missing.', 'Required column "pricingBasis" is missing.']);
  });
  it('skips the example row in every template', () => {
    for (const t of TABLE_NAMES) expect(csvToRecords(t, csvTemplate(t), fixture())).toMatchObject({ rows: [], errors: [] });
  });
});

describe('local changes', () => {
  const ds = fixture({ pricing: [price({})] });
  it('applies edits and drops them once published', () => {
    const renamed = { ...ds.groupBuys[0], name: 'Renamed' };
    const c = mergeEdits(ds, {}, [{ table: 'groupBuys', upserts: [renamed as never] }]);
    const next = applyChanges(ds, c);
    expect(next.groupBuys[0].name).toBe('Renamed');
    expect(ds.groupBuys[0].name).toBe('Alpha Group');
    expect(countChanges(mergeEdits(next, c, []))).toBe(0);
  });
  it('detects records that changed on the site after they were edited', () => {
    const c = mergeEdits(ds, {}, [{ table: 'groupBuys', upserts: [{ ...ds.groupBuys[0], name: 'Mine' } as never] }]);
    expect(findConflicts(ds, c)).toEqual([]);
    const moved = { ...ds, groupBuys: [{ ...ds.groupBuys[0], name: 'Theirs' }] };
    expect(findConflicts(moved, c)).toEqual([{ table: 'groupBuys', id: 'gb-a' }]);
  });
  it('forgets records that were added and then deleted locally', () => {
    const c = mergeEdits(ds, {}, [{ table: 'peptides', upserts: [rec('peptides', { id: 'pep-n', name: 'New' })] }]);
    expect(countChanges(mergeEdits(ds, c, [{ table: 'peptides', deletes: ['pep-n'] }]))).toBe(0);
  });
  it('finds references and observation changes', () => {
    expect(findReferences(ds, 'peptides', 'pep-reta')).toEqual([{ table: 'pricing', id: 'pr-1' }]);
    const p = ds.pricing[0] as PriceRecord;
    expect(observationChanged(p, { ...p, notes: 'x' })).toBe(false);
    expect(observationChanged(p, { ...p, price: 1 })).toBe(true);
  });
  it('creates readable unique IDs', () => {
    const taken = new Set(['pr-1-reta-30mg']);
    expect(makeId('pricing', price({}), (id) => taken.has(id))).toBe('pr-1-reta-30mg-2');
  });
  it('writes fields in a fixed order', () => {
    const keys = Object.keys(JSON.parse(serializeTable('peptides', [{ name: 'A', id: 'pep-a' }]))[0]);
    expect(keys).toEqual(['id', 'name']);
  });
});

describe('search and filters', () => {
  const db = buildDb(
    fixture({
      events: [
        { id: 'ev-3', groupBuyId: 'gb-a', name: 'Round 3', testingCovered: ['tt-mp', 'tt-endo'], scheduledStart: '2026-05-01', shippingFeeStructure: 'per_order', shippingFeeAmount: 20 },
        { id: 'ev-4', groupBuyId: 'gb-a', name: 'Round 4', shippingFeeStructure: 'percentage', shippingFeeAmount: 10 },
      ],
      pricing: [price({}), price({ id: 'pr-2', eventId: 'ev-3', price: 90 }), price({ id: 'pr-3', eventId: 'ev-3', peptideId: 'pep-hcg', strength: 5000, strengthUnit: 'IU' })],
    }),
  );
  const f = (q: string) => parseFilters(new URLSearchParams(q));
  const events = (q: string) => filterEvents(db.events.values(), f(q)).map((e) => e.rec.id);
  const prices = (q: string) => filterPrices(db.prices, f(q)).map((p) => p.rec.id);
  it('finds a peptide by its abbreviation', () => {
    expect(search(buildSearchIndex(db), 'reta')[0]).toMatchObject({ kind: 'Peptide', label: 'Retatrutide' });
    expect(search(buildSearchIndex(db), 'm/p')[0].label).toBe('Mass and Purity');
    expect(search(buildSearchIndex(db), '  ')).toEqual([]);
  });
  it('matches any or all selected testing types', () => {
    expect(events('type=tt-mp&type=tt-endo')).toEqual(['ev-1', 'ev-3']);
    expect(events('type=tt-mp&type=tt-endo&typeMode=all')).toEqual(['ev-3']);
  });
  it('never matches unknown values in a range', () => {
    expect(events('shippingMin=0')).toEqual(['ev-3']);
    expect(events('from=2020-01-01')).toEqual(['ev-3']);
    expect(prices('ppmMin=0')).toEqual(['pr-1', 'pr-2']);
  });
  it('combines filters', () => {
    expect(prices('peptide=pep-reta&ppmMax=0.4&type=tt-endo')).toEqual(['pr-2']);
    expect(prices('strength=5000 IU')).toEqual(['pr-3']);
    expect(events('peptide=pep-hcg&priceMin=100')).toEqual(['ev-3']);
  });
  it('knows every parameter it reads', () => {
    expect(new Set(FILTER_PARAMS).size).toBe(FILTER_PARAMS.length);
    expect(TABLES.pricing.file).toBe('pricing.json');
  });
});
