import { emptyDataset, newRecord } from '../src/lib/model.ts';
import type { AnyRecord, Dataset, TableName } from '../src/lib/types.ts';

export const rec = (t: TableName, r: Record<string, unknown>) => ({ ...newRecord(t), ...r }) as AnyRecord;

/** A small valid dataset: one organization, two events, two peptides, one lab, two testing types. */
export function fixture(extra: Partial<Record<TableName, Record<string, unknown>[]>> = {}): Dataset {
  const base: Partial<Record<TableName, Record<string, unknown>[]>> = {
    groupBuys: [{ id: 'gb-a', name: 'Alpha Group', aliases: ['AG'] }],
    events: [
      { id: 'ev-1', groupBuyId: 'gb-a', name: 'Round 1', testingCovered: ['tt-mp'], laboratoryIds: ['lab-x'] },
      { id: 'ev-2', groupBuyId: 'gb-a', name: 'Round 2' },
    ],
    peptides: [
      { id: 'pep-reta', name: 'Retatrutide', abbreviations: ['RETA'] },
      { id: 'pep-hcg', name: 'Human Chorionic Gonadotropin', abbreviations: ['HCG'], measurementUnit: 'IU' },
    ],
    vendors: [
      { id: 'vn-one', name: 'Vendor One', aliases: ['V1'] },
      { id: 'vn-two', name: 'Vendor Two' },
    ],
    laboratories: [{ id: 'lab-x', name: 'Lab X' }],
    testingTypes: [
      { id: 'tt-mp', name: 'Mass and Purity', abbreviation: 'M/P' },
      { id: 'tt-endo', name: 'Endotoxins' },
    ],
  };
  const ds = emptyDataset() as unknown as Record<TableName, AnyRecord[]>;
  for (const t of Object.keys(ds) as TableName[]) ds[t] = [...(base[t] ?? []), ...(extra[t] ?? [])].map((r) => rec(t, r));
  return ds as unknown as Dataset;
}

export const price = (r: Record<string, unknown>) => ({
  id: 'pr-1', eventId: 'ev-1', peptideId: 'pep-reta', strength: 30, strengthUnit: 'mg', vialsPerKit: 10, kitSizeSource: r.vialsPerKit === null ? null : 'stated', pricingBasis: 'per_kit', price: 150, recordedDate: '2026-01-05', ...r,
});
