/** Builds the in-memory indexes and derived values that every page reads. */
import { percentChange, priceMetrics, timelineMetrics, toMilligrams, type PriceMetrics, type TimelineKey, type TimelineMetric } from './calc.ts';
import type { Dataset, GbEvent, GroupBuy, Laboratory, Peptide, PriceRecord, TestingRecord, TestingType, Vendor } from './types.ts';

export interface PriceRow {
  rec: PriceRecord;
  event: EventRow;
  peptide: Peptide;
  /** null = unknown. */
  vendor: Vendor | null;
  m: PriceMetrics;
  /** An entry later marked as a mistake. Kept in history, left out of statistics. */
  corrected: boolean;
  /** No later revision exists. */
  current: boolean;
  /** Change in price per vial from the previous comparable observation. */
  change: { pct: number; previous: PriceRow } | null;
}

export interface EventRow {
  rec: GbEvent;
  org: GroupBuy;
  prices: PriceRow[];
  tests: TestingRecord[];
  timeline: Record<TimelineKey, TimelineMetric>;
  /** Actual start, otherwise scheduled start. */
  start: string | null;
}

export type Coverage = 'documented' | 'reported' | 'submitted' | 'announced' | 'cancelled' | 'not-included' | 'unknown';

export interface Db {
  ds: Dataset;
  orgs: Map<string, GroupBuy>;
  events: Map<string, EventRow>;
  peptides: Map<string, Peptide>;
  vendors: Map<string, Vendor>;
  labs: Map<string, Laboratory>;
  types: Map<string, TestingType>;
  eventsByOrg: Map<string, EventRow[]>;
  prices: PriceRow[];
  pricesByPeptide: Map<string, PriceRow[]>;
  testsByPeptide: Map<string, TestingRecord[]>;
}

const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};
const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));

/** Observations are comparable when organization, product, vendor, strength, kit size and currency all match. */
const comparableKey = (r: PriceRow) =>
  [
    r.event.org.id,
    r.peptide.id,
    r.vendor?.id,
    toMilligrams(r.rec.strength, r.rec.strengthUnit) ?? `${r.rec.strength}${r.rec.strengthUnit}`,
    r.rec.vialsPerKit,
    r.rec.currency,
  ].join('|');

export function buildDb(ds: Dataset): Db {
  const orgs = byId(ds.groupBuys);
  const peptides = byId(ds.peptides);
  const vendors = byId(ds.vendors);
  const events = new Map<string, EventRow>();
  const eventsByOrg = new Map<string, EventRow[]>();
  for (const rec of ds.events) {
    const org = orgs.get(rec.groupBuyId);
    if (!org) continue;
    const row: EventRow = { rec, org, prices: [], tests: [], timeline: timelineMetrics(rec), start: rec.actualStart ?? rec.scheduledStart };
    events.set(rec.id, row);
    push(eventsByOrg, org.id, row);
  }
  for (const list of eventsByOrg.values()) list.sort((a, b) => (b.start ?? '').localeCompare(a.start ?? ''));

  const revisedBy = new Map<string, PriceRecord>();
  for (const p of ds.pricing) if (p.revisionOf) revisedBy.set(p.revisionOf, p);

  const prices: PriceRow[] = [];
  const pricesByPeptide = new Map<string, PriceRow[]>();
  const series = new Map<string, PriceRow[]>();
  for (const rec of ds.pricing) {
    const event = events.get(rec.eventId);
    const peptide = peptides.get(rec.peptideId);
    if (!event || !peptide) continue;
    const next = revisedBy.get(rec.id);
    const row: PriceRow = {
      rec,
      event,
      peptide,
      vendor: vendors.get(rec.vendorId ?? '') ?? null,
      m: priceMetrics(rec),
      corrected: next?.revisionType === 'correction',
      current: !next,
      change: null,
    };
    prices.push(row);
    event.prices.push(row);
    push(pricesByPeptide, peptide.id, row);
    // Without a kit size there is no way to know the observations are comparable.
    if (!row.corrected && rec.vialsPerKit !== null) push(series, comparableKey(row), row);
  }
  const depth = (p: PriceRecord) => {
    let n = 0;
    const all = new Set<string>();
    for (let cur = p.revisionOf; cur && !all.has(cur); cur = byRecord.get(cur)?.revisionOf ?? null) {
      all.add(cur);
      n++;
    }
    return n;
  };
  const byRecord = byId(ds.pricing);
  for (const list of series.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.rec.recordedDate.localeCompare(b.rec.recordedDate) || depth(a.rec) - depth(b.rec) || a.rec.id.localeCompare(b.rec.id));
    for (let i = 1; i < list.length; i++) {
      const pct = percentChange(list[i - 1].m.vialPrice, list[i].m.vialPrice);
      if (pct !== null) list[i].change = { pct, previous: list[i - 1] };
    }
  }

  const testsByPeptide = new Map<string, TestingRecord[]>();
  for (const t of ds.testingRecords) {
    events.get(t.eventId)?.tests.push(t);
    if (t.peptideId) push(testsByPeptide, t.peptideId, t);
  }
  return {
    ds,
    orgs,
    events,
    peptides,
    vendors,
    labs: byId(ds.laboratories),
    types: byId(ds.testingTypes),
    eventsByOrg,
    prices,
    pricesByPeptide,
    testsByPeptide,
  };
}

export const recordCoverage = (t: TestingRecord): Coverage => {
  switch (t.status) {
    case 'Results Published':
      return t.reportUrl ? 'documented' : 'reported';
    case 'Submitted':
      return 'submitted';
    case 'Announced':
      return 'announced';
    case 'Cancelled':
      return 'cancelled';
    case 'Not Included':
      return 'not-included';
    default:
      return 'unknown';
  }
};

const RANK: Coverage[] = ['documented', 'reported', 'submitted', 'announced', 'cancelled', 'not-included', 'unknown'];

/**
 * The furthest documented stage for one testing type in one event. It describes at least
 * one product; `documented` counts the reports so readers can see how many.
 */
export function eventCoverage(e: EventRow, typeId: string): { state: Coverage; documented: number; records: number } {
  const recs = e.tests.filter((t) => t.testingTypeId === typeId);
  const listed = e.rec.testingCovered;
  let state: Coverage = listed === null ? 'unknown' : listed.includes(typeId) ? 'announced' : 'not-included';
  let documented = 0;
  for (const r of recs) {
    const s = recordCoverage(r);
    if (s === 'documented') documented++;
    if (s !== 'unknown' && RANK.indexOf(s) < RANK.indexOf(state)) state = s;
  }
  // Every record cancelled outranks the original announcement.
  if (state === 'announced' && recs.length && recs.every((r) => r.status === 'Cancelled')) state = 'cancelled';
  return { state, documented, records: recs.length };
}

/** Testing types announced for an event or evidenced by its records. */
export function eventTypes(e: EventRow): Set<string> {
  const out = new Set(e.rec.testingCovered ?? []);
  for (const t of e.tests) if (['Announced', 'Submitted', 'Results Published'].includes(t.status)) out.add(t.testingTypeId);
  return out;
}

/** Laboratories listed on the event or named in its records. */
export function eventLabs(e: EventRow): Set<string> {
  const out = new Set(e.rec.laboratoryIds ?? []);
  for (const t of e.tests) if (t.laboratoryId) out.add(t.laboratoryId);
  return out;
}
