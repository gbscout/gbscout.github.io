import { isoDate, parseDate, totalVials } from './calc.ts';
import { FEE_LABELS } from './model.ts';
import type { FeeStructure, PriceRecord } from './types.ts';

const formats = new Map<string, Intl.NumberFormat>();

export function money(v: number, currency = 'USD', maxDigits = 2): string {
  const key = `${currency}${maxDigits}`;
  let f = formats.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: maxDigits });
    } catch {
      f = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: maxDigits });
    }
    formats.set(key, f);
  }
  return f.format(v);
}
/** Per-milligram prices are small, so they keep a third decimal. */
export const BASIS_UNIT = { per_kit: 'kit', per_vial: 'vial', per_gram: 'gram' } as const;
export const perMg = (v: number, currency = 'USD') => money(v, currency, 3);

const dateFormat = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
export const date = (s: string) => {
  const t = parseDate(s);
  return t === null ? s : dateFormat.format(t);
};
export const dateOf = (t: number) => date(isoDate(t));

export const days = (n: number) => `${n} ${Math.abs(n) === 1 ? 'day' : 'days'}`;
export const delay = (n: number) => (n === 0 ? 'On time' : n > 0 ? `${days(n)} late` : `${days(-n)} early`);
/** The number of vials in a kit, marked when the source did not print it. */
export const kitSize = (p: Pick<PriceRecord, 'vialsPerKit' | 'kitSizeSource'>) => (p.vialsPerKit === null ? null : `${count(p.vialsPerKit, 'vial')}${p.kitSizeSource === 'assumed' ? ' (assumed)' : ''}`);
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const percent = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;

export function fee(structure: FeeStructure, amount: number | null, currency: string): string | null {
  if (structure === 'unknown') return null;
  if (structure === 'included') return 'Included in listed price';
  if (amount === null) return `${FEE_LABELS[structure]}, amount unknown`;
  if (structure === 'percentage') return `${amount}% of product price`;
  return `${money(amount, currency)} ${FEE_LABELS[structure].toLowerCase()}`;
}

/** Vials announced for one test, keeping the total and the variance vials apart. */
export const announcedVials = (variance: number | undefined) =>
  variance === undefined ? '1 vial by default, variance vials unknown' : `${count(totalVials(variance)!, 'vial')} announced, including ${count(variance, 'variance vial')}`;
