/** CSV reading and writing, plus conversion between CSV rows and records. */
import { feeInclusive, priceMetrics } from './calc.ts';
import { TABLES, normalizeRecord, type Field } from './model.ts';
import { nameKey } from './text.ts';
import type { AnyRecord, Dataset, GbEvent, PriceRecord, TableName } from './types.ts';

export function parseDelimited(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

/** A leading apostrophe stops spreadsheets from running text as a formula. */
const guard = (s: string) => (/^'*[=+\-@\t]/.test(s) ? `'${s}` : s);
const unguard = (s: string) => (/^'+[=+\-@\t]/.test(s) ? s.slice(1) : s);

const quote = (s: string) => (/[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s);
export const toCsv = (rows: string[][]) => rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n';

/** Written for a list that is documented as empty; a blank cell means unknown. */
const NONE = 'none';

const cellOf = (f: Field, v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.length ? guard(v.join(' | ')) : f.kind === 'refs' ? NONE : '';
  if (typeof v === 'object') return Object.entries(v).map(([id, n]) => `${id}: ${n}`).join(' | ');
  if (typeof v === 'string') return guard(v);
  return String(v);
};

/** Calculated columns. They are exported for reference and checked, not stored, on import. */
export const CALCULATED = ['totalMilligrams', 'pricePerVial', 'pricePerMilligram'] as const;
/** Exported for reference only. */
const REFERENCE = ['peptideName', 'vendorName', 'eventName', 'groupBuyName', 'feeInclusiveKitPrice'];

const round = (n: number | null) => (n === null ? '' : String(+n.toFixed(6)));

export function tableToCsv(table: TableName, records: readonly unknown[], ds: Dataset): string {
  const fields = TABLES[table].fields;
  const pricing = table === 'pricing';
  const header = [...fields.map((f) => f.name), ...(pricing ? [...CALCULATED, ...REFERENCE] : [])];
  const events = new Map(ds.events.map((e) => [e.id, e]));
  const orgs = new Map(ds.groupBuys.map((g) => [g.id, g.name]));
  const peptides = new Map(ds.peptides.map((p) => [p.id, p.name]));
  const vendors = new Map(ds.vendors.map((v) => [v.id, v.name]));
  const rows = records.map((r) => {
    const rec = r as AnyRecord;
    const row = fields.map((f) => cellOf(f, rec[f.name]));
    if (pricing) {
      const p = r as PriceRecord;
      const m = priceMetrics(p);
      const ev = events.get(p.eventId) as GbEvent | undefined;
      row.push(round(m.totalMg), round(m.vialPrice), round(m.perMg));
      row.push(guard(peptides.get(p.peptideId) ?? ''), guard(vendors.get(p.vendorId ?? '') ?? ''), guard(ev?.name ?? ''), guard(orgs.get(ev?.groupBuyId ?? '') ?? ''));
      row.push(ev ? round(feeInclusive(p, ev).kitTotal) : '');
    }
    return row;
  });
  return toCsv([header, ...rows]);
}

/** Look up a record by ID, name, abbreviation or alternative name. Ambiguous names resolve to nothing. */
export function makeResolver(ds: Dataset) {
  const maps = new Map<TableName, Map<string, string | null>>();
  const build = (t: TableName) => {
    const map = new Map<string, string | null>();
    const rows = ds[t] as unknown as AnyRecord[];
    const put = (key: string, id: string) => map.set(key, map.has(key) && map.get(key) !== id ? null : id);
    for (const r of rows)
      for (const v of [r.name, r.abbreviation, r.abbreviations, r.aliases, r.alternativeNames].flat())
        if (typeof v === 'string' && nameKey(v)) put(`n:${nameKey(v)}`, r.id);
    // Rounds share names across organizations, so "Organization + event name" also works.
    if (t === 'events') {
      const orgs = new Map(ds.groupBuys.map((g) => [g.id, [g.name, ...g.aliases]]));
      for (const e of ds.events) for (const o of orgs.get(e.groupBuyId) ?? []) put(`n:${nameKey(`${o} ${e.name}`)}`, e.id);
    }
    for (const r of rows) map.set(`i:${r.id}`, r.id);
    return map;
  };
  return (t: TableName, text: string): string | null => {
    if (!maps.has(t)) maps.set(t, build(t));
    const map = maps.get(t)!;
    return map.get(`i:${text.trim()}`) ?? map.get(`n:${nameKey(text)}`) ?? null;
  };
}

export interface ParsedRow {
  /** Line in the file, counting the header as 1. */
  line: number;
  record: AnyRecord;
  errors: string[];
}

export function csvToRecords(table: TableName, text: string, ds: Dataset): { rows: ParsedRow[]; errors: string[]; columns: string[] } {
  const [header, ...body] = parseDelimited(text);
  if (!header) return { rows: [], errors: ['The file is empty.'], columns: [] };
  const fields = TABLES[table].fields;
  const errors: string[] = [];
  const find = (h: string) => fields.find((f) => nameKey(f.name) === nameKey(h) || nameKey(f.label) === nameKey(h));
  const cols = header.map((h) => {
    const f = find(h);
    const calc = CALCULATED.find((c) => nameKey(c) === nameKey(h));
    const extra = REFERENCE.some((c) => nameKey(c) === nameKey(h));
    if (!f && !calc && !(table === 'pricing' && extra) && h.trim()) errors.push(`Column "${h}" is not recognized. Compare the header with the template.`);
    return { f, calc: table === 'pricing' ? calc : undefined };
  });
  const names = cols.map((c) => c.f?.name).filter(Boolean);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) errors.push(`Column "${twice}" appears twice.`);
  // Units and pricing basis change the calculations, so they must be stated, never assumed.
  const defaults: Record<string, unknown> = {};
  for (const f of fields)
    if (f.required && f.initial !== undefined && !['strengthUnit', 'measurementUnit', 'pricingBasis'].includes(f.name)) defaults[f.name] = f.initial;
  for (const f of fields) if (f.required && f.kind !== 'id' && !(f.name in defaults) && !names.includes(f.name)) errors.push(`Required column "${f.name}" is missing.`);
  if (errors.length) return { rows: [], errors, columns: [] };

  const resolve = makeResolver(ds);
  const rows: ParsedRow[] = [];
  body.forEach((cells, i) => {
    if (/^EXAMPLE/.test(cells[0] ?? '')) return;
    const raw: Record<string, unknown> = { ...defaults };
    const errs: string[] = [];
    const checks: [string, number][] = [];
    if (cells.length > header.length) errs.push(`This row has ${cells.length} cells but the header has ${header.length}. Put quotes around text that contains commas.`);
    cols.forEach(({ f, calc }, c) => {
      const text = unguard((cells[c] ?? '').trim());
      if (calc && text) checks.push([calc, Number(text)]);
      if (!f || text === '') return;
      switch (f.kind) {
        case 'number':
        case 'integer': {
          const n = Number(text.replace(/^[$€£]/, '').replace(/,(?=\d{3}(\D|$))/g, ''));
          if (Number.isFinite(n)) raw[f.name] = n;
          else errs.push(`${f.label}: "${text}" is not a number.`);
          break;
        }
        case 'date': {
          // Excel rewrites 2026-01-31 as 1/31/2026 when it saves a CSV. Other forms are left for validation to reject.
          const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
          raw[f.name] = us ? `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : text;
          break;
        }
        case 'bool':
          if (/^(true|yes|1)$/i.test(text)) raw[f.name] = true;
          else if (/^(false|no|0)$/i.test(text)) raw[f.name] = false;
          else errs.push(`${f.label}: "${text}" must be true or false.`);
          break;
        case 'enum':
          raw[f.name] = f.options!.find((o) => nameKey(o) === nameKey(text) || nameKey(f.optionLabels?.[o] ?? '') === nameKey(text)) ?? text;
          break;
        case 'strings':
          raw[f.name] = text.split('|').map((s) => s.trim()).filter(Boolean);
          break;
        case 'refs':
          raw[f.name] = nameKey(text) === NONE ? [] : text.split('|').map((s) => s.trim()).filter(Boolean).map((s) => resolve(f.ref!, s) ?? s);
          break;
        case 'counts': {
          const counts: Record<string, number> = {};
          for (const part of text.split('|').map((s) => s.trim()).filter(Boolean)) {
            const m = /^(.+):\s*(\d+)$/.exec(part);
            const id = m && (resolve(f.ref!, m[1]) ?? m[1].trim());
            if (!id) errs.push(`${f.label}: "${part}" must be written as a name and a whole number, such as "M/P: 3".`);
            else if (id in counts) errs.push(`${f.label}: "${part}" repeats a test that is already in this cell.`);
            else counts[id] = Number(m[2]);
          }
          raw[f.name] = counts;
          break;
        }
        case 'ref':
          raw[f.name] = resolve(f.ref!, text) ?? text;
          break;
        default:
          raw[f.name] = text;
      }
    });
    const record = normalizeRecord(table, raw);
    if (table === 'pricing' && checks.length && typeof record.price === 'number' && typeof record.strength === 'number' && record.strengthUnit && record.pricingBasis) {
      const m = priceMetrics(record as unknown as PriceRecord);
      const expected: Record<string, number | null> = { totalMilligrams: m.totalMg, pricePerVial: m.vialPrice, pricePerMilligram: m.perMg };
      for (const [name, given] of checks) {
        const want = expected[name];
        if (want === null) errs.push(`${name} is ${given}, but it cannot be calculated from this row. Leave it blank.`);
        else if (!(Math.abs(given - want) <= Math.max(0.006, Math.abs(want) * 0.005)))
          errs.push(`${name} is ${given}, but strength, vials and price give ${round(want)}. Check the units and the pricing basis.`);
      }
    }
    rows.push({ line: i + 2, record, errors: errs });
  });
  return { rows, errors, columns: names as string[] };
}
