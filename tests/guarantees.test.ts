import { describe, expect, it } from 'vitest';
import { clearLimits, keepGuarantees, recordedGuarantees } from '../src/lib/guarantees.ts';
import type { PriceRecord } from '../src/lib/types.ts';
import { price, rec } from './helpers.ts';

const listing = (r: Record<string, unknown>) => rec('pricing', price(r)) as unknown as PriceRecord;
const texts = (r: Record<string, unknown>) => recordedGuarantees(listing(r)).map((g) => g.text);

describe('vendor guarantees', () => {
  it('describes each guarantee and leaves unknown ones out', () => {
    expect(texts({})).toEqual([]);
    expect(texts({ massGuarantee: 'guaranteed', massMinPercent: 95, purityGuarantee: 'guaranteed', endotoxinGuarantee: 'guaranteed', endotoxinLimit: 5, endotoxinUnit: 'EU/vial', dimerGuarantee: 'guaranteed', dimerMaxPercent: 0, reshipGuarantee: 'not_offered' })).toEqual([
      'Mass at least 95% of label',
      'Purity, limit not stated',
      'Endotoxins at most 5 EU per vial',
      'Dimer at most 0%',
      'No reship if seized',
    ]);
  });
  it('drops a limit when its guarantee is withdrawn', () => {
    expect(clearLimits({ purityGuarantee: null, purityMinPercent: 99, massGuarantee: 'guaranteed', massMinPercent: 95 })).toEqual({ purityGuarantee: null, purityMinPercent: null, massGuarantee: 'guaranteed', massMinPercent: 95 });
  });
  it('keeps earlier guarantees only where the new record says nothing', () => {
    const prior = listing({ purityGuarantee: 'guaranteed', purityMinPercent: 99, massGuarantee: 'guaranteed', massMinPercent: 95, guaranteeTerms: 'Refund' });
    expect(keepGuarantees(listing({ purityGuarantee: 'guaranteed' }), prior)).toMatchObject({ purityGuarantee: 'guaranteed', purityMinPercent: null, massMinPercent: 95, guaranteeTerms: 'Refund' });
  });
});
