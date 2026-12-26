import { describe, expect, it } from 'vitest';
import { applyChanges, mergeEdits } from '../src/lib/changes.ts';
import { planImport, readImport, toEdits } from '../src/lib/importing.ts';
import type { Dataset, TableName } from '../src/lib/types.ts';
import { validateDataset } from '../src/lib/validate.ts';
import { fixture, price } from './helpers.ts';

const HEAD = 'id,eventId,peptideId,strength,strengthUnit,vialsPerKit,pricingBasis,price,recordedDate';
const run = (ds: Dataset, text: string, table: TableName = 'pricing', opts = {}, name = 'x.csv') => {
  const read = readImport(name, text, table, ds);
  expect(read.errors).toEqual([]);
  return planImport(ds, ds, read.sources, { replace: false, skipErrors: false, today: '2026-12-01', ...opts });
};
const apply = (ds: Dataset, plan: ReturnType<typeof run>) => applyChanges(ds, mergeEdits(ds, {}, toEdits(plan)));

describe('importing', () => {
  const ds = fixture({ pricing: [price({ notes: 'keep me' })] });
  it('adds rows, creates IDs and stays valid', () => {
    const plan = run(ds, `${HEAD}\n,AG Round 1,reta,10,mg,10,per_kit,60,2026-01-05\n,AG Round 2,reta,10,mg,10,per_kit,61,2026-02-05`);
    expect(plan.rows.map((r) => [r.state, r.errors])).toEqual([['new', []], ['new', []]]);
    const next = apply(ds, plan);
    expect(next.pricing).toHaveLength(3);
    expect(validateDataset(next, '2026-12-01').filter((i) => i.level === 'error')).toEqual([]);
  });
  it('refuses to overwrite a published price', () => {
    const plan = run(ds, `${HEAD}\npr-1,ev-1,pep-reta,30,mg,10,per_kit,140,2026-01-05`);
    expect(plan.rows[0].errors[0]).toMatch(/overwrite the published price/);
  });
  it('keeps columns that the file does not have', () => {
    const plan = run(ds, 'id,name,measurementUnit\npep-reta,Retatrutide acetate,mg', 'peptides');
    expect(plan.rows[0]).toMatchObject({ state: 'changed', record: { name: 'Retatrutide acetate', abbreviations: ['RETA'], lastUpdated: '2026-12-01' } });
  });
  it('blocks bad rows, or leaves them out when asked', () => {
    const text = `${HEAD}\n,ev-1,reta,10,mg,10,per_kit,-5,2026-01-05\n,ev-1,reta,5,mg,10,per_kit,30,2026-01-05\n,ev-none,reta,5,mg,10,per_kit,30,2026-01-05`;
    const plan = run(ds, text, 'pricing', { skipErrors: true });
    expect(plan.rows.map((r) => r.errors.length > 0)).toEqual([true, false, true]);
    expect(plan.errors).toEqual([]);
    expect(apply(ds, plan).pricing).toHaveLength(2);
  });
  it('reports records that a replacement would orphan', () => {
    const plan = run(ds, 'id,name,measurementUnit\npep-new,New Peptide,mg', 'peptides', { replace: true });
    expect(plan.removed.map((r) => r.id)).toEqual(['pep-reta', 'pep-hcg']);
    expect(plan.errors[0]).toMatch(/pr-1: Peptide refers to "pep-reta"/);
  });
  it('round-trips a full JSON export', () => {
    const plan = run(ds, JSON.stringify(ds), 'pricing', { replace: true }, 'all.json');
    expect(plan.rows.every((r) => r.state === 'unchanged')).toBe(true);
    expect(plan.removed).toEqual([]);
    expect(toEdits(plan)).toEqual([]);
  });
  it('explains files it cannot read', () => {
    expect(readImport('a.json', '{oops', 'pricing', ds).errors[0]).toMatch(/not valid JSON/);
    expect(readImport('a.json', '{"prices":[]}', 'pricing', ds).errors[0]).toMatch(/not a table/);
  });
});
