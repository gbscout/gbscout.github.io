/** Combined filters. Every filter is a URL parameter so a filtered view can be bookmarked. */
import { isGuaranteed } from './guarantees.ts';
import { eventLabs, eventTypes, type EventRow, type PriceRow } from './db.ts';

export interface Range {
  min: number | null;
  max: number | null;
}

export interface Filters {
  q: string;
  org: string[];
  event: string[];
  peptide: string[];
  strength: string[];
  vendor: string[];
  /** Guarantee keys. A listing must state all of them. */
  guarantee: string[];
  from: string | null;
  to: string | null;
  price: Range;
  ppm: Range;
  lab: string[];
  type: string[];
  typeMode: 'all' | 'any';
  testStatus: string[];
  status: string[];
  currency: string | null;
  shipping: Range;
  admin: Range;
  testing: Range;
  shippingBy: string | null;
  adminBy: string | null;
  testingBy: string | null;
}

export type FilterKey = keyof Filters;

const LISTS = ['org', 'event', 'peptide', 'strength', 'vendor', 'guarantee', 'lab', 'type', 'testStatus', 'status'] as const;
const RANGES = ['price', 'ppm', 'shipping', 'admin', 'testing'] as const;
const SINGLES = ['from', 'to', 'currency', 'shippingBy', 'adminBy', 'testingBy'] as const;

const num = (s: string | null) => (s === null || s.trim() === '' || !Number.isFinite(+s) ? null : +s);

export function parseFilters(p: URLSearchParams): Filters {
  const f = { q: p.get('q') ?? '', typeMode: p.get('typeMode') === 'all' ? 'all' : 'any' } as Filters;
  for (const k of LISTS) f[k] = p.getAll(k).filter(Boolean);
  for (const k of RANGES) f[k] = { min: num(p.get(`${k}Min`)), max: num(p.get(`${k}Max`)) };
  for (const k of SINGLES) f[k] = p.get(k) || null;
  return f;
}

export const FILTER_PARAMS = [
  'q',
  'typeMode',
  ...LISTS,
  ...SINGLES,
  ...RANGES.flatMap((k) => [`${k}Min`, `${k}Max`]),
];

export const strengthKey = (r: { strength: number | null; strengthUnit: string | null }) => `${r.strength} ${r.strengthUnit}`;

const inRange = (v: number | null, r: Range) =>
  (r.min === null && r.max === null) || (v !== null && (r.min === null || v >= r.min) && (r.max === null || v <= r.max));

/** Unknown dates never match an active date filter. */
const inDates = (d: string | null, f: Filters) =>
  (!f.from && !f.to) || (d !== null && (!f.from || d >= f.from) && (!f.to || d <= f.to));

function feeMatches(e: EventRow, key: 'shipping' | 'admin' | 'testing', f: Filters) {
  const structure = e.rec[`${key}FeeStructure`];
  const by = f[`${key}By`];
  const range = f[key];
  if (by && structure !== by) return false;
  if (range.min === null && range.max === null) return true;
  // A percentage and a cash amount are not comparable, so percentages need to be chosen by structure.
  if (structure === 'percentage' && by !== 'percentage') return false;
  return inRange(e.rec[`${key}FeeAmount`], range);
}

/** Everything except dates and price-level filters. */
export function eventMatchesBase(e: EventRow, f: Filters): boolean {
  if (f.org.length && !f.org.includes(e.org.id)) return false;
  if (f.event.length && !f.event.includes(e.rec.id)) return false;
  if (f.status.length && !f.status.includes(e.rec.status)) return false;
  if (f.lab.length) {
    const labs = eventLabs(e);
    if (!f.lab.some((l) => labs.has(l))) return false;
  }
  if (f.type.length) {
    const types = eventTypes(e);
    if (!(f.typeMode === 'all' ? f.type.every((t) => types.has(t)) : f.type.some((t) => types.has(t)))) return false;
  }
  if (f.testStatus.length) {
    const has = e.tests.some((t) => f.testStatus.includes(t.status) && (!f.type.length || f.type.includes(t.testingTypeId)));
    if (!has) return false;
  }
  return feeMatches(e, 'shipping', f) && feeMatches(e, 'admin', f) && feeMatches(e, 'testing', f);
}

const hasPriceFilter = (f: Filters) =>
  !!(f.peptide.length || f.strength.length || f.vendor.length || f.guarantee.length || f.currency) || [f.price, f.ppm].some((r) => r.min !== null || r.max !== null);

function priceMatchesOwn(p: PriceRow, f: Filters): boolean {
  if (f.peptide.length && !f.peptide.includes(p.peptide.id)) return false;
  if (f.strength.length && !f.strength.includes(strengthKey(p.rec))) return false;
  if (f.vendor.length && !f.vendor.includes(p.vendor?.id ?? '')) return false;
  if (!f.guarantee.every((g) => isGuaranteed(p.rec, g))) return false;
  if (f.currency && p.rec.currency !== f.currency) return false;
  return inRange(p.rec.price, f.price) && inRange(p.m.perMg, f.ppm);
}

const textMatch = (q: string, ...parts: string[]) => {
  const hay = parts.join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
};

export function filterPrices(rows: PriceRow[], f: Filters): PriceRow[] {
  const ok = new Map<EventRow, boolean>();
  return rows.filter((p) => {
    let e = ok.get(p.event);
    if (e === undefined) ok.set(p.event, (e = eventMatchesBase(p.event, f)));
    if (!e || !priceMatchesOwn(p, f) || !inDates(p.rec.recordedDate, f)) return false;
    return !f.q || textMatch(f.q, p.peptide.name, ...p.peptide.abbreviations, ...p.peptide.alternativeNames, p.vendor?.name ?? '', ...(p.vendor?.aliases ?? []), p.event.rec.name, p.event.org.name, ...p.event.org.aliases);
  });
}

/** With price filters set, an event matches when at least one of its current prices matches all of them. */
export function filterEvents(rows: Iterable<EventRow>, f: Filters): EventRow[] {
  const needPrice = hasPriceFilter(f);
  const out: EventRow[] = [];
  for (const e of rows) {
    if (!eventMatchesBase(e, f) || !inDates(e.start, f)) continue;
    if (needPrice && !e.prices.some((p) => p.current && priceMatchesOwn(p, f))) continue;
    if (f.q && !textMatch(f.q, e.rec.name, e.org.name, ...e.org.aliases)) continue;
    out.push(e);
  }
  return out;
}
