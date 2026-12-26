/** Turns imported rows into proposed edits, with every problem reported before anything is saved. */
import { makeId, observationChanged, stable, applyChanges, mergeEdits, type Edit } from './changes.ts';
import { csvToRecords } from './csv.ts';
import { TABLES, TABLE_NAMES, normalizeRecord } from './model.ts';
import type { AnyRecord, Dataset, PriceRecord, TableName } from './types.ts';
import { validateDataset } from './validate.ts';

export interface PlannedRow {
  table: TableName;
  record: AnyRecord;
  /** Where the row came from, such as "Line 4". */
  where: string;
  state: 'new' | 'changed' | 'unchanged';
  errors: string[];
  warnings: string[];
}
export interface ImportPlan {
  rows: PlannedRow[];
  removed: { table: TableName; id: string }[];
  /** Problems with the file as a whole, or with existing records the import would break. */
  errors: string[];
}
export interface ImportSource {
  table: TableName;
  rows: { where: string; record: AnyRecord; errors: string[]; columns?: string[] }[];
}

export function readImport(name: string, text: string, table: TableName, ds: Dataset): { sources: ImportSource[]; errors: string[] } {
  if (!/\.json$/i.test(name) && !/^\s*[[{]/.test(text)) {
    const { rows, errors, columns } = csvToRecords(table, text, ds);
    return { sources: [{ table, rows: rows.map((r) => ({ where: `Line ${r.line}`, record: r.record, errors: r.errors, columns })) }], errors };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { sources: [], errors: [`The file is not valid JSON. ${(e as Error).message}`] };
  }
  const errors: string[] = [];
  const read = (t: TableName, list: unknown): ImportSource => ({
    table: t,
    rows: (list as unknown[]).flatMap((r, i) => {
      if (r && typeof r === 'object' && !Array.isArray(r)) return [{ where: `Record ${i + 1}`, record: normalizeRecord(t, r as Record<string, unknown>), errors: [] }];
      errors.push(`${TABLES[t].label}: record ${i + 1} is not an object.`);
      return [];
    }),
  });
  if (Array.isArray(data)) return { sources: [read(table, data)], errors };
  const sources: ImportSource[] = [];
  for (const [k, v] of Object.entries(data as object)) {
    if (!TABLE_NAMES.includes(k as TableName)) errors.push(`"${k}" is not a table. Expected: ${TABLE_NAMES.join(', ')}.`);
    else if (!Array.isArray(v)) errors.push(`"${k}" must be a list.`);
    else sources.push(read(k as TableName, v));
  }
  if (!sources.length && !errors.length) errors.push('The file has no tables.');
  return { sources, errors };
}

export function planImport(ds: Dataset, published: Dataset, sources: ImportSource[], opts: { replace: boolean; skipErrors: boolean; today: string }): ImportPlan {
  const plan: ImportPlan = { rows: [], removed: [], errors: [] };
  for (const { table, rows } of sources) {
    const current = new Map((ds[table] as unknown as AnyRecord[]).map((r) => [r.id, r]));
    const pub = new Map((published[table] as unknown as AnyRecord[]).map((r) => [r.id, r]));
    const seen = new Set<string>();
    for (const { where, record, errors, columns } of rows) {
      const errs = [...errors];
      let rec: AnyRecord = { ...record };
      if (!rec.id) rec.id = makeId(table, rec, (id) => current.has(id) || seen.has(id));
      const old = current.get(rec.id);
      // Columns that are not in the file keep their current value.
      if (old && columns) rec = { ...old, ...Object.fromEntries(columns.map((c) => [c, record[c]])), id: rec.id };
      if (seen.has(rec.id)) errs.push(`ID "${rec.id}" appears more than once in the file.`);
      seen.add(rec.id);
      const state = !old ? 'new' : stable(old) === stable(rec) ? 'unchanged' : 'changed';
      if (state !== 'unchanged' && (!rec.lastUpdated || rec.lastUpdated === old?.lastUpdated)) rec.lastUpdated = opts.today;
      const was = table === 'pricing' ? pub.get(rec.id) : undefined;
      if (was && observationChanged(was as unknown as PriceRecord, rec as unknown as PriceRecord))
        errs.push(`This would overwrite the published price "${rec.id}". Add a new row with a blank id, revisionOf set to "${rec.id}", and revisionType set to price_change or correction.`);
      plan.rows.push({ table, record: rec, where, state, errors: errs, warnings: [] });
    }
    if (opts.replace) for (const id of current.keys()) if (!seen.has(id)) plan.removed.push({ table, id });
  }

  const check = (rows: PlannedRow[]) => {
    const next = applyChanges(ds, mergeEdits(ds, {}, toEdits({ ...plan, rows })));
    const byKey = new Map(rows.map((r) => [`${r.table}|${r.record.id}`, r]));
    const before = new Set(validateDataset(ds, opts.today).map((i) => `${i.table}|${i.id}|${i.message}`));
    const outside: string[] = [];
    for (const i of validateDataset(next, opts.today)) {
      const row = byKey.get(`${i.table}|${i.id}`);
      if (row) (i.level === 'error' ? row.errors : row.warnings).push(i.message);
      else if (i.level === 'error' && !before.has(`${i.table}|${i.id}|${i.message}`)) outside.push(`${TABLES[i.table].label}, ${i.id}: ${i.message}`);
    }
    return outside;
  };
  const sound = plan.rows.filter((r) => !r.errors.length);
  plan.errors = check(sound);
  if (opts.skipErrors) {
    // Leaving rows out can orphan others, so check again without them.
    const kept = plan.rows.filter((r) => !r.errors.length);
    if (kept.length < sound.length) {
      for (const r of kept) r.warnings = [];
      plan.errors = check(kept);
    }
  }
  return plan;
}

export function toEdits(plan: Pick<ImportPlan, 'rows' | 'removed'>): Edit[] {
  return TABLE_NAMES.map((table) => ({
    table,
    upserts: plan.rows.filter((r) => r.table === table && r.state !== 'unchanged' && !r.errors.length).map((r) => r.record),
    deletes: plan.removed.filter((r) => r.table === table).map((r) => r.id),
  })).filter((e) => e.upserts.length || e.deletes.length);
}
