/** What a vendor promises for one product listing. A promise is never evidence of a test result. */
import { TABLES } from './model.ts';
import type { GuaranteeKey, PriceRecord } from './types.ts';

interface GuaranteeDef {
  key: GuaranteeKey;
  label: string;
  /** Shown when guaranteed. A missing limit is named, never assumed. */
  yes: (p: PriceRecord) => string;
  no: string;
}

const limit = (name: string, words: string, v: number | null, unit: string) => (v === null ? `${name}, limit not stated` : `${name} ${words} ${v.toLocaleString('en-US')}${unit}`);

export const GUARANTEES: GuaranteeDef[] = [
  { key: 'mass', label: 'Mass', yes: (p) => limit('Mass', 'at least', p.massMinPercent, '% of label'), no: 'No mass guarantee' },
  { key: 'purity', label: 'Purity', yes: (p) => limit('Purity', 'at least', p.purityMinPercent, '%'), no: 'No purity guarantee' },
  { key: 'endotoxin', label: 'Endotoxins', yes: (p) => limit('Endotoxins', 'at most', p.endotoxinLimit, ` ${(p.endotoxinUnit ?? 'EU, unit unknown').replace('/', ' per ')}`), no: 'No endotoxin guarantee' },
  { key: 'dimer', label: 'HGH dimer', yes: (p) => limit('Dimer', 'at most', p.dimerMaxPercent, '%'), no: 'No dimer guarantee' },
  { key: 'reship', label: 'Reship if seized', yes: () => 'Reship if seized', no: 'No reship if seized' },
];

export const GUARANTEE_FIELDS = TABLES.pricing.fields.filter((f) => f.group === 'guarantees');

export const isGuaranteed = (p: PriceRecord, key: string) => p[`${key as GuaranteeKey}Guarantee`] === 'guaranteed';

/** The recorded guarantees in a fixed order. Anything left out is unknown. */
export const recordedGuarantees = (p: PriceRecord) =>
  GUARANTEES.flatMap((g) => {
    const status = p[`${g.key}Guarantee`];
    return status ? [{ key: g.key, offered: status === 'guaranteed', text: status === 'guaranteed' ? g.yes(p) : g.no }] : [];
  });

/** A limit cannot outlive the guarantee it belongs to. */
export function clearLimits<T extends Record<string, unknown>>(rec: T): T {
  const stale = GUARANTEE_FIELDS.filter((f) => f.needs && rec[f.needs] !== 'guaranteed' && rec[f.name] != null);
  return stale.length ? { ...rec, ...Object.fromEntries(stale.map((f) => [f.name, null])) } : rec;
}

/** Keeps the earlier record's guarantees wherever the new one says nothing. */
export function keepGuarantees(next: PriceRecord, prior: PriceRecord): PriceRecord {
  const out = { ...next } as unknown as Record<string, unknown>;
  const [a, b] = [next, prior] as unknown as Record<string, unknown>[];
  for (const f of GUARANTEE_FIELDS) if ((a[f.needs ?? f.name] ?? null) === null) out[f.name] = b[f.name] ?? null;
  return out as unknown as PriceRecord;
}
