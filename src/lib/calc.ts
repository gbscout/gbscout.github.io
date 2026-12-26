/** Pure calculations. Each returns null when an input is unknown; nothing is assumed to be zero. */
import type { FeeStructure, GbEvent, PriceRecord } from './types.ts';

const MG_PER_UNIT: Record<string, number> = { mg: 1, mcg: 0.001, g: 1000 };

/** Convert a mass to milligrams. IU and volume units return null: they have no general mass conversion. */
export function toMilligrams(value: number | null, unit: string | null): number | null {
  if (value === null || unit === null) return null;
  const factor = MG_PER_UNIT[unit];
  return factor === undefined ? null : value * factor;
}

export const isMassUnit = (unit: string | null) => unit !== null && unit in MG_PER_UNIT;

export interface PriceMetrics {
  /** Price for the whole kit. */
  kitPrice: number | null;
  vialPrice: number | null;
  /** Nominal milligrams in the whole kit. */
  totalMg: number | null;
  perMg: number | null;
}

export type PriceInput = Pick<PriceRecord, 'strength' | 'strengthUnit' | 'vialsPerKit' | 'pricingBasis' | 'price'>;

/** A test uses one vial, and each variance vial adds one. Null when the variance vials are unknown. */
export const totalVials = (varianceVials: number | null | undefined) => (varianceVials === null || varianceVials === undefined ? null : 1 + varianceVials);

export function priceMetrics(p: PriceInput): PriceMetrics {
  // Raw powder has no vial or kit, so only the price per milligram applies.
  if (p.pricingBasis === 'per_gram') return { kitPrice: null, vialPrice: null, totalMg: null, perMg: p.price / MG_PER_UNIT.g };
  const vials = p.vialsPerKit !== null && p.vialsPerKit > 0 ? p.vialsPerKit : null;
  const perKit = p.pricingBasis === 'per_kit';
  const kitPrice = perKit ? p.price : vials === null ? null : p.price * vials;
  const vialPrice = perKit ? (vials === null ? null : p.price / vials) : p.price;
  const mgPerVial = toMilligrams(p.strength, p.strengthUnit);
  const totalMg = mgPerVial === null || vials === null ? null : mgPerVial * vials;
  let perMg: number | null = null;
  if (kitPrice !== null && totalMg) perMg = kitPrice / totalMg;
  else if (vialPrice !== null && mgPerVial) perMg = vialPrice / mgPerVial;
  return { kitPrice, vialPrice, totalMg, perMg };
}

export function percentChange(previous: number | null, next: number | null): number | null {
  if (previous === null || next === null || previous === 0) return null;
  return ((next - previous) / previous) * 100;
}

export interface Stats {
  count: number;
  mean: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
}

export function stats(values: Iterable<number | null>): Stats {
  const v: number[] = [];
  for (const x of values) if (x !== null && Number.isFinite(x)) v.push(x);
  if (!v.length) return { count: 0, mean: null, median: null, min: null, max: null };
  v.sort((a, b) => a - b);
  const mid = v.length >> 1;
  return {
    count: v.length,
    mean: v.reduce((a, b) => a + b, 0) / v.length,
    median: v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2,
    min: v[0],
    max: v[v.length - 1],
  };
}

/* ---------- Fees ---------- */

export interface FeeInclusive {
  kitTotal: number | null;
  vialTotal: number | null;
  perMg: number | null;
  /** Why the total could not be calculated. */
  missing: string[];
  assumptions: string[];
}

type FeeEvent = Pick<
  GbEvent,
  | 'feeCurrency'
  | 'shippingFeeStructure'
  | 'shippingFeeAmount'
  | 'adminFeeStructure'
  | 'adminFeeAmount'
  | 'testingFeeStructure'
  | 'testingFeeAmount'
>;

/**
 * Allocates fees to one kit. Per-order fees are spread over `kitsPerOrder`, which the
 * reader chooses and which is always reported as an assumption.
 */
export function feeInclusive(p: PriceInput & { currency: string }, ev: FeeEvent, kitsPerOrder = 1): FeeInclusive {
  const m = priceMetrics(p);
  const missing: string[] = [];
  const assumptions: string[] = [];
  if (p.pricingBasis === 'per_gram') missing.push('kit (sold as raw powder)');
  else if (m.kitPrice === null || p.vialsPerKit === null) missing.push('vials per kit');
  const kit = m.kitPrice ?? 0;
  let total = kit;
  const fees: [string, FeeStructure, number | null][] = [
    ['shipping fee', ev.shippingFeeStructure, ev.shippingFeeAmount],
    ['admin fee', ev.adminFeeStructure, ev.adminFeeAmount],
    ['testing fee', ev.testingFeeStructure, ev.testingFeeAmount],
  ];
  for (const [label, structure, amount] of fees) {
    if (structure === 'included') continue;
    if (structure === 'unknown' || amount === null) {
      missing.push(label);
      continue;
    }
    if (structure === 'percentage') {
      total += (kit * amount) / 100;
      assumptions.push(`${label} percentage applies to the product price only`);
      continue;
    }
    if (amount !== 0 && ev.feeCurrency !== p.currency) {
      missing.push(`${label} in ${p.currency}`);
      continue;
    }
    if (structure === 'per_kit') total += amount;
    else if (structure === 'per_vial') total += amount * (p.vialsPerKit ?? 0);
    else {
      total += amount / kitsPerOrder;
      if (amount !== 0) assumptions.push(`${label} spread over ${kitsPerOrder} ${kitsPerOrder === 1 ? 'kit' : 'kits'} per order`);
    }
  }
  if (missing.length) return { kitTotal: null, vialTotal: null, perMg: null, missing, assumptions };
  return {
    kitTotal: total,
    vialTotal: total / p.vialsPerKit!,
    perMg: m.totalMg ? total / m.totalMg : null,
    missing,
    assumptions,
  };
}

/* ---------- Dates ---------- */

const DAY = 86_400_000;

/** Parse YYYY-MM-DD to a UTC timestamp; null for anything that is not a real calendar date. */
export function parseDate(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return new Date(t).toISOString().slice(0, 10) === s ? t : null;
}

export const isoDate = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Today's date in the reader's time zone. */
export function today(): string {
  const d = new Date();
  return isoDate(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

/** Calendar days from a to b. */
export function daysBetween(a: string | null, b: string | null): number | null {
  const x = parseDate(a);
  const y = parseDate(b);
  return x === null || y === null ? null : Math.round((y - x) / DAY);
}

export interface TimelineMetric {
  key: string;
  label: string;
  days: number | null;
  missing: string[];
}

type TimelineInput = Pick<GbEvent, 'scheduledStart' | 'scheduledEnd' | 'actualStart' | 'actualEnd' | 'completionDate'>;

const DATE_LABELS: Record<keyof TimelineInput, string> = {
  scheduledStart: 'scheduled start',
  scheduledEnd: 'scheduled end',
  actualStart: 'actual start',
  actualEnd: 'actual end',
  completionDate: 'completion date',
};

export type TimelineKey = 'scheduledDuration' | 'actualDuration' | 'openingDelay' | 'closingDelay' | 'closeToCompletion' | 'totalTime';

const TIMELINE: [TimelineKey, string, keyof TimelineInput, keyof TimelineInput][] = [
  ['scheduledDuration', 'Scheduled duration', 'scheduledStart', 'scheduledEnd'],
  ['actualDuration', 'Actual duration', 'actualStart', 'actualEnd'],
  ['openingDelay', 'Opening delay', 'scheduledStart', 'actualStart'],
  ['closingDelay', 'Closing delay', 'scheduledEnd', 'actualEnd'],
  ['closeToCompletion', 'Closure to completion', 'actualEnd', 'completionDate'],
  ['totalTime', 'Opening to completion', 'actualStart', 'completionDate'],
];

export function timelineMetrics(ev: TimelineInput): Record<TimelineKey, TimelineMetric> {
  const out = {} as Record<TimelineKey, TimelineMetric>;
  for (const [key, label, from, to] of TIMELINE) {
    out[key] = {
      key,
      label,
      days: daysBetween(ev[from], ev[to]),
      missing: [from, to].filter((f) => parseDate(ev[f]) === null).map((f) => DATE_LABELS[f]),
    };
  }
  return out;
}
