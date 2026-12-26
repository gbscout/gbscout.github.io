/**
 * Writes fictional demonstration data to data/. The output is the same on every run.
 * It refuses to run when data/ holds real organizations, events, prices or tests.
 */
import { isoDate, parseDate } from '../src/lib/calc.ts';
import { TABLE_NAMES, normalizeRecord } from '../src/lib/model.ts';
import type { AnyRecord, Dataset, FeeStructure, TableName } from '../src/lib/types.ts';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir, readDataset, readRaw, writeDataset } from './io.ts';

if (existsSync(join(dataDir, 'events.json'))) {
  const now = readDataset();
  const real = [...now.groupBuys, ...now.events, ...now.pricing, ...now.testingRecords].filter((r) => !r.isDemo);
  if (real.length) {
    console.error(`data/ holds ${real.length} records that are not demonstration data. Nothing was written.`);
    process.exit(1);
  }
}

let seed = 20261224;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a: number, b: number) => Math.round(a + rnd() * (b - a));
const shuffle = <T>(xs: T[]) => xs.map((x) => [rnd(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
const plus = (d: string, days: number) => isoDate(parseDate(d)! + days * 86_400_000);
const NOW = '2026-12-24';
const past = (d: string) => (d <= NOW ? d : null);

const out = Object.fromEntries(TABLE_NAMES.map((t) => [t, []])) as unknown as Record<TableName, AnyRecord[]>;
const add = (t: TableName, r: Record<string, unknown>, demo = true) => {
  const rec = normalizeRecord(t, { ...r, ...(demo ? { isDemo: true } : {}) });
  out[t].push(rec);
  return rec;
};

// Peptides are real names; the prices attached to them below are invented.
const PEPTIDES: [string, string, string[], string[], string, number, number[]][] = [
  // id, name, abbreviations, alternative names, unit, demo USD per unit, strengths
  ['semaglutide', 'Semaglutide', ['SEMA'], [], 'mg', 0.72, [5, 10, 20]],
  ['tirzepatide', 'Tirzepatide', ['TIRZ', 'TZP'], [], 'mg', 0.42, [10, 30, 60]],
  ['retatrutide', 'Retatrutide', ['RETA'], ['LY3437943'], 'mg', 0.68, [10, 20, 30]],
  ['cagrilintide', 'Cagrilintide', ['CAGRI'], [], 'mg', 1.55, [5, 10]],
  ['bpc-157', 'BPC-157', ['BPC'], ['Body Protection Compound-157'], 'mg', 0.55, [5, 10]],
  ['tb-500', 'Thymosin Beta-4', ['TB4'], ['TB-500'], 'mg', 0.98, [5, 10]],
  ['ghk-cu', 'GHK-Cu', ['GHK'], ['Copper Tripeptide-1'], 'mg', 0.062, [50, 100]],
  ['ipamorelin', 'Ipamorelin', ['IPA'], [], 'mg', 0.62, [5, 10]],
  ['cjc-1295-no-dac', 'CJC-1295 without DAC', ['CJC no DAC'], ['Modified GRF 1-29', 'Mod GRF 1-29'], 'mg', 1.1, [5, 10]],
  ['tesamorelin', 'Tesamorelin', ['TESA'], [], 'mg', 1.45, [5, 10]],
  ['mots-c', 'MOTS-c', ['MOTS'], [], 'mg', 0.7, [10, 40]],
  ['epitalon', 'Epitalon', [], ['Epithalon'], 'mg', 0.33, [10, 50]],
  ['selank', 'Selank', [], [], 'mg', 0.58, [5, 10]],
  ['semax', 'Semax', [], [], 'mg', 0.56, [5, 10]],
  ['thymosin-alpha-1', 'Thymosin Alpha-1', ['TA1'], ['Thymalfasin'], 'mg', 1.6, [5, 10]],
  ['hgh', 'Human Growth Hormone', ['HGH'], ['Somatropin'], 'IU', 0.42, [24, 36]],
  ['hcg', 'Human Chorionic Gonadotropin', ['HCG'], [], 'IU', 0.0021, [5000]],
];
const NOTES: Record<string, string> = {
  hgh: 'Measured in IU. No conversion to milligrams is applied.',
  hcg: 'Measured in IU. No conversion to milligrams is applied.',
  'tb-500': 'Often listed as TB-500, a name also used for a shorter fragment. Check what the source describes.',
};
for (const [id, name, abbreviations, alternativeNames, measurementUnit] of PEPTIDES)
  add(
    'peptides',
    { id: `pep-${id}`, name, abbreviations, alternativeNames, measurementUnit, lastUpdated: NOW, notes: NOTES[id] ?? null },
    false,
  );

const LABS: [string, string, string, string | null][] = [
  ['northlight', 'Northlight Analytical (Demo)', 'NLA', 'United States'],
  ['bluepeak', 'Bluepeak Assay Works (Demo)', 'BAW', 'Czech Republic'],
  ['meridian', 'Meridian Test Bench (Demo)', 'MTB', 'Canada'],
  ['quayside', 'Quayside Microbiology (Demo)', 'QSM', 'United Kingdom'],
  ['fernhill', 'Fernhill Laboratories (Demo)', 'FHL', null],
];
for (const [id, name, abbr, country] of LABS)
  add('laboratories', { id: `lab-${id}`, name, abbreviations: [abbr], country, website: country ? `https://example.com/${id}` : null, notes: 'Fictional laboratory.', lastUpdated: NOW });

const VENDORS: [string, string, string][] = [
  ['juniper', 'Juniper Synthesis (Demo)', 'JSY'],
  ['larkspur', 'Larkspur Supply (Demo)', 'LKS'],
];
for (const [id, name, alias] of VENDORS) add('vendors', { id: `vn-${id}`, name, aliases: [alias], notes: 'Fictional vendor.', lastUpdated: NOW });

/** One vendor states every limit. The other states less, so the demo also shows missing limits and refusals. */
const PROMISES: Record<string, unknown>[] = [
  { massGuarantee: 'guaranteed', massMinPercent: 95, purityGuarantee: 'guaranteed', purityMinPercent: 99, endotoxinGuarantee: 'guaranteed', endotoxinLimit: 5, endotoxinUnit: 'EU/vial', reshipGuarantee: 'guaranteed', guaranteeTerms: 'One reship per order.' },
  { massGuarantee: 'guaranteed', purityGuarantee: 'guaranteed', purityMinPercent: 98, reshipGuarantee: 'not_offered' },
];

type Fee = [FeeStructure, number | null];
interface Org {
  id: string;
  name: string;
  aliases: string[];
  description: string;
  status: string;
  level: number;
  speed: [number, number];
  delay: [number, number];
  shipping: Fee;
  admin: Fee;
  testing: Fee;
  labs: string[];
  types: string[] | null;
  perVial?: boolean;
  currency?: string;
  starts: string[];
}
const ORGS: Org[] = [
  {
    id: 'harborline', name: 'Harborline Collective (Demo)', aliases: ['HLC'], description: 'Fictional organization with regular rounds and broad announced testing.', status: 'Active',
    level: 1, speed: [38, 62], delay: [0, 3], shipping: ['per_order', 25], admin: ['percentage', 5], testing: ['per_kit', 3], labs: ['northlight', 'quayside'],
    types: ['tt-mp', 'tt-endotoxins', 'tt-sterility'], starts: ['2025-02-03', '2025-05-05', '2025-08-04', '2025-11-03', '2026-02-02', '2026-05-04', '2026-08-03', '2026-11-02'],
  },
  {
    id: 'summit', name: 'Summit Row Buyers (Demo)', aliases: ['SRB', 'Summit Row'], description: 'Fictional organization with lower prices and longer delays.', status: 'Active',
    level: 0.86, speed: [70, 118], delay: [2, 16], shipping: ['per_order', 40], admin: ['per_order', 15], testing: ['unknown', null], labs: ['bluepeak'],
    types: ['tt-mp'], starts: ['2025-03-17', '2025-07-14', '2025-11-10', '2026-03-16', '2026-07-13', '2026-11-16'],
  },
  {
    id: 'cedar', name: 'Cedar Lane Group (Demo)', aliases: ['CLG'], description: 'Fictional organization that lists prices per vial.', status: 'Active',
    level: 1.18, speed: [24, 40], delay: [0, 2], shipping: ['per_order', 18], admin: ['included', null], testing: ['included', null], labs: ['meridian', 'northlight'],
    types: ['tt-mp', 'tt-endotoxins', 'tt-heavy-metals', 'tt-fentanyl'], perVial: true, starts: ['2025-06-02', '2025-09-08', '2025-12-01', '2026-03-02', '2026-06-01', '2026-09-07', '2026-12-07'],
  },
  {
    id: 'tidewater', name: 'Tidewater Exchange (Demo)', aliases: ['TWX'], description: 'Fictional organization with incomplete public information.', status: 'Unknown',
    level: 0.95, speed: [50, 80], delay: [0, 9], shipping: ['unknown', null], admin: ['unknown', null], testing: ['unknown', null], labs: [],
    types: null, starts: ['2025-04-07', '2025-10-06', '2026-04-06'],
  },
  {
    id: 'alder', name: 'Alder Street Buy (Demo)', aliases: ['ASB'], description: 'Fictional organization that lists prices in euros.', status: 'Active',
    level: 1.05, speed: [45, 66], delay: [0, 5], shipping: ['per_order', 22], admin: ['per_kit', 2], testing: ['per_order', 12], labs: ['fernhill', 'quayside'],
    types: ['tt-mp', 'tt-sterility'], currency: 'EUR', starts: ['2026-01-12', '2026-04-20', '2026-08-17', '2026-11-30'],
  },
  {
    id: 'granite', name: 'Granite Point Co-op (Demo)', aliases: ['GPC'], description: 'Fictional organization that is no longer running events.', status: 'Inactive',
    level: 1.1, speed: [55, 95], delay: [1, 12], shipping: ['per_order', 35], admin: ['per_vial', 0.25], testing: ['per_order', 0], labs: ['bluepeak', 'meridian'],
    types: ['tt-mp', 'tt-endotoxins'], starts: ['2025-01-20', '2025-04-28', '2025-09-22'],
  },
];

for (const o of ORGS) {
  add('groupBuys', {
    id: `gb-${o.id}`, name: o.name, aliases: o.aliases, description: o.description, dateAdded: plus(o.starts[0], -7), status: o.status,
    sourceReference: o.types ? `https://example.com/demo/${o.id}` : null, verification: o.types ? 'Documented' : 'Unverified', notes: 'Fictional demonstration organization.', lastUpdated: NOW,
  });
  o.starts.forEach((start, n) => {
    const round = n + 1;
    const cancelled = o.id === 'summit' && n === 2;
    const scheduledEnd = plus(start, between(7, 14));
    const lateOpen = between(...o.delay);
    const actualStart = plus(start, Math.floor(lateOpen / 2));
    const actualEnd = plus(scheduledEnd, lateOpen);
    const completion = plus(actualEnd, between(...o.speed));
    const sparse = o.types === null;
    let status = 'Completed';
    if (cancelled) status = 'Cancelled';
    else if (actualStart > NOW) status = 'Announced';
    else if (actualEnd > NOW) status = 'Open';
    else if (completion > NOW) status = plus(actualEnd, 12) > NOW ? 'Closed' : plus(actualEnd, 25) > NOW ? 'Awaiting Shipment' : plus(actualEnd, 45) > NOW ? 'Testing in Progress' : 'Awaiting Distribution';
    else if (sparse && n === 2) status = 'Unknown';
    const done = status === 'Completed';
    const event = `ev-${o.id}-round-${round}`;
    // Testing grew over time in the demo, so later rounds cover more categories.
    const types = o.types && (n < 2 ? o.types.slice(0, Math.max(1, o.types.length - 1)) : o.types);
    const labs = sparse ? null : o.labs.map((l) => `lab-${l}`);
    const growth = 1 + 0.03 * n;
    const fee = (f: Fee): Fee => (f[1] && f[0] === 'per_order' ? [f[0], Math.round(f[1] * growth)] : f);
    const [ship, adm, tst] = [o.shipping, o.admin, o.testing].map(fee);
    add('events', {
      id: event, groupBuyId: `gb-${o.id}`, name: `Demo Round ${round}`, status, scheduledStart: start, scheduledEnd: sparse && n === 0 ? null : scheduledEnd,
      actualStart: cancelled || (sparse && n === 1) ? null : past(actualStart), actualEnd: cancelled ? null : past(actualEnd),
      completionDate: done && !(sparse && n === 0) ? completion : null,
      feeCurrency: o.currency ?? 'USD', shippingFeeStructure: ship[0], shippingFeeAmount: ship[1], adminFeeStructure: adm[0], adminFeeAmount: adm[1], testingFeeStructure: tst[0], testingFeeAmount: tst[1],
      laboratoryIds: labs, testingCovered: types,
      announcedVarianceVials: types && n > 1 ? Object.fromEntries(types.map((t) => [t, t === 'tt-mp' ? 3 : 1])) : null, sourceReference: sparse ? null : `https://example.com/demo/${o.id}/round-${round}`, verification: sparse ? 'Unverified' : 'Documented',
      notes: cancelled ? 'Fictional event. Cancelled before opening in this demonstration.' : 'Fictional demonstration event.',
      lastUpdated: done ? completion : status === 'Unknown' ? '2026-07-01' : past(plus(actualEnd, 10)) ?? NOW,
    });

    const listed = shuffle(PEPTIDES).slice(0, sparse ? 6 : between(8, 12));
    const announcedOn = plus(start, -5);
    const seen = announcedOn > NOW ? NOW : announcedOn;
    const products: [string, number, string][] = [];
    for (const [pid, , , , unit, perUnit, strengths] of listed) {
      for (const strength of strengths) {
        if (rnd() < 0.25 && strengths.length > 1) continue;
        products.push([`pep-${pid}`, strength, unit]);
        const vials = sparse && rnd() < 0.3 ? null : pid === 'tirzepatide' && strength === 60 ? 5 : 10;
        const volume = 1 - 0.12 * strengths.indexOf(strength);
        const months = (parseDate(start)! - Date.UTC(2025, 0, 1)) / 2_629_800_000;
        const perVialPrice = perUnit * strength * volume * o.level * (1 - 0.011 * months) * (0.93 + rnd() * 0.14) * (o.currency === 'EUR' ? 0.92 : 1);
        const perVial = o.perVial || vials === null;
        const price = perVial ? Math.max(1, Math.round(perVialPrice * 4) / 4) : Math.max(5, Math.round(perVialPrice * vials!));
        const id = `pr-${o.id}-round-${round}-${pid}-${strength}${unit.toLowerCase()}`;
        const row = {
          eventId: event, peptideId: `pep-${pid}`, vendorId: sparse ? null : `vn-${VENDORS[pid.length % 2][0]}`, ...(sparse ? {} : PROMISES[pid.length % 2]), ...(pid === 'hgh' && !sparse ? { dimerGuarantee: 'guaranteed', dimerMaxPercent: 2 } : {}), strength, strengthUnit: unit, vialsPerKit: vials, kitSizeSource: vials === null ? null : sparse ? 'assumed' : 'stated', pricingBasis: perVial ? 'per_vial' : 'per_kit', currency: o.currency ?? 'USD',
          sourceReference: sparse ? null : `https://example.com/demo/${o.id}/round-${round}/prices`, verification: sparse ? 'Unverified' : 'Documented',
        };
        add('pricing', { ...row, id, price, recordedDate: seen, revisionType: 'initial', lastUpdated: seen });
        const roll = rnd();
        const later = plus(seen, between(2, 6));
        if (later <= NOW && roll < 0.07)
          add('pricing', { ...row, id: `${id}-r2`, price: perVial ? price + 0.5 : Math.round(price * (rnd() < 0.5 ? 0.93 : 1.06)) + 1, recordedDate: later, revisionType: 'price_change', revisionOf: id, notes: 'The announced price changed.', lastUpdated: later });
        else if (later <= NOW && roll < 0.1)
          add('pricing', { ...row, id: `${id}-c2`, price: perVial ? price + 1 : price + 10, recordedDate: seen, revisionType: 'correction', revisionOf: id, notes: 'Corrects a data-entry mistake in the earlier record.', lastUpdated: later });
      }
    }

    if (!types || !labs) return;
    const tested = shuffle(products).slice(0, between(3, 5));
    const micro = ['tt-endotoxins', 'tt-sterility'];
    let serial = 0;
    for (const [peptideId, strength, strengthUnit] of tested)
      for (const testingTypeId of types) {
        if (testingTypeId !== 'tt-mp' && rnd() < 0.45) continue;
        const submitted = plus(actualEnd, between(8, 20));
        const published = plus(submitted, between(9, 24));
        let st = 'Announced';
        if (cancelled) st = 'Cancelled';
        else if (published <= NOW && rnd() < 0.85) st = 'Results Published';
        else if (submitted <= NOW) st = 'Submitted';
        const report = st === 'Results Published' && rnd() < 0.9;
        serial++;
        add('testingRecords', {
          id: `tr-${o.id}-round-${round}-${String(serial).padStart(2, '0')}`, eventId: event, testingTypeId, status: st, peptideId, strength, strengthUnit,
          batch: st === 'Announced' || cancelled ? null : `DEMO-${o.id.slice(0, 2).toUpperCase()}${round}${between(10, 99)}`,
          laboratoryId: labs[micro.includes(testingTypeId) && labs.length > 1 ? 1 : 0],
          varianceVials: n > 1 ? (testingTypeId === 'tt-mp' ? 3 : 1) : null,
          dateSubmitted: st === 'Announced' || cancelled ? null : submitted, dateResultsPublished: st === 'Results Published' ? published : null,
          reportUrl: report ? `https://example.com/demo-coa/${o.id}-${round}-${serial}` : null, verification: report ? 'Documented' : 'Unverified',
          notes: 'Fictional testing record. The report link is a placeholder.', lastUpdated: st === 'Results Published' ? published : st === 'Submitted' ? submitted : NOW,
        });
      }
  });
}

out.testingTypes = readRaw('testingTypes').map((r) => normalizeRecord('testingTypes', r));
writeDataset(out as unknown as Dataset);
for (const t of TABLE_NAMES) console.log(t, out[t].length);
