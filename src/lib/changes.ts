/**
 * Local edits are kept as a set of changes on top of the published data, not as a copy.
 * The same shape can later be sent to an authenticated API instead of downloaded.
 */
import { TABLES, TABLE_NAMES, normalizeRecord } from './model.ts';
import { slug } from './text.ts';
import type { AnyRecord, Dataset, PriceRecord, TableName } from './types.ts';

export interface TableChanges {
  upserts: Record<string, AnyRecord>;
  deletes: string[];
  /** Published version of each touched record when it was first edited; null for new records. */
  base: Record<string, string | null>;
}
export type ChangeSet = Partial<Record<TableName, TableChanges>>;

const same = (a: unknown, b: unknown) => stable(a) === stable(b);
/** JSON with sorted keys, skipping undefined, so field order does not count as a change. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.entries(v)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`)
      .join(',')}}`;
  return JSON.stringify(v ?? null);
}

export function applyChanges(ds: Dataset, changes: ChangeSet): Dataset {
  const out = { ...ds } as Record<TableName, unknown>;
  for (const t of TABLE_NAMES) {
    const c = changes[t];
    if (!c) continue;
    const gone = new Set(c.deletes);
    const seen = new Set<string>();
    const rows: AnyRecord[] = [];
    for (const r of ds[t] as unknown as AnyRecord[]) {
      if (gone.has(r.id)) continue;
      seen.add(r.id);
      rows.push(c.upserts[r.id] ?? r);
    }
    for (const r of Object.values(c.upserts)) if (!seen.has(r.id)) rows.push(r);
    out[t] = rows;
  }
  return out as unknown as Dataset;
}

export interface Edit {
  table: TableName;
  upserts?: AnyRecord[];
  deletes?: string[];
}

/** Adds edits to a change set and drops anything that now equals the published data. */
export function mergeEdits(published: Dataset, changes: ChangeSet, edits: Edit[]): ChangeSet {
  const out: ChangeSet = { ...changes };
  for (const { table, upserts = [], deletes = [] } of edits) {
    const pub = new Map((published[table] as unknown as AnyRecord[]).map((r) => [r.id, r]));
    const prev = out[table];
    const next: TableChanges = { upserts: { ...prev?.upserts }, deletes: [...(prev?.deletes ?? [])], base: { ...prev?.base } };
    const touch = (id: string) => {
      if (!(id in next.base)) next.base[id] = pub.has(id) ? stable(pub.get(id)) : null;
    };
    for (const r of upserts) {
      touch(r.id);
      next.upserts[r.id] = r;
      next.deletes = next.deletes.filter((d) => d !== r.id);
    }
    if (deletes.length) {
      const drop = new Set(deletes);
      for (const id of deletes) {
        touch(id);
        delete next.upserts[id];
      }
      next.deletes = [...next.deletes.filter((d) => !drop.has(d)), ...deletes.filter((id) => pub.has(id))];
    }
    out[table] = next;
  }
  return pruneChanges(published, out);
}

/** Removes edits that are already published. */
export function pruneChanges(published: Dataset, changes: ChangeSet): ChangeSet {
  const out: ChangeSet = {};
  for (const t of TABLE_NAMES) {
    const c = changes[t];
    if (!c) continue;
    const pub = new Map((published[t] as unknown as AnyRecord[]).map((r) => [r.id, r]));
    const upserts = Object.fromEntries(Object.entries(c.upserts).filter(([id, r]) => !pub.has(id) || !same(pub.get(id), r)));
    const deletes = c.deletes.filter((id) => pub.has(id));
    const base = Object.fromEntries(Object.entries(c.base).filter(([id]) => id in upserts || deletes.includes(id)));
    if (Object.keys(upserts).length || deletes.length) out[t] = { upserts, deletes, base };
  }
  return out;
}

/** Records changed on the site since they were edited here. Publishing the draft would overwrite them. */
export function findConflicts(published: Dataset, changes: ChangeSet): { table: TableName; id: string }[] {
  const out: { table: TableName; id: string }[] = [];
  for (const t of TABLE_NAMES) {
    const c = changes[t];
    if (!c) continue;
    const pub = new Map((published[t] as unknown as AnyRecord[]).map((r) => [r.id, r]));
    for (const [id, was] of Object.entries(c.base)) if ((pub.has(id) ? stable(pub.get(id)) : null) !== was) out.push({ table: t, id });
  }
  return out;
}

export const countChanges = (c: ChangeSet) =>
  TABLE_NAMES.reduce((n, t) => n + Object.keys(c[t]?.upserts ?? {}).length + (c[t]?.deletes.length ?? 0), 0);

/** Records that would break if this one were deleted. */
export function findReferences(ds: Dataset, table: TableName, id: string): { table: TableName; id: string }[] {
  const out: { table: TableName; id: string }[] = [];
  for (const t of TABLE_NAMES)
    for (const f of TABLES[t].fields) {
      if (f.ref !== table) continue;
      for (const r of ds[t] as unknown as AnyRecord[]) {
        const v = r[f.name];
        if (v === id || (Array.isArray(v) ? v.includes(id) : f.kind === 'counts' && v !== null && typeof v === 'object' && id in v)) out.push({ table: t, id: r.id });
      }
    }
  return out;
}

/** Brings a draft saved by an older version of the site up to the current fields, so new fields do not look like conflicts. */
export function upgradeChanges(changes: ChangeSet): ChangeSet {
  const out: ChangeSet = {};
  for (const t of TABLE_NAMES) {
    const c = changes[t];
    if (!c) continue;
    out[t] = {
      ...c,
      upserts: Object.fromEntries(Object.entries(c.upserts).map(([id, r]) => [id, normalizeRecord(t, r)])),
      base: Object.fromEntries(Object.entries(c.base).map(([id, was]) => [id, was && stable(normalizeRecord(t, JSON.parse(was)))])),
    };
  }
  return out;
}

/** Fields that make up a price observation. Changing one needs a new record, not an overwrite. */
export const OBSERVATION_FIELDS = ['eventId', 'peptideId', 'strength', 'strengthUnit', 'vialsPerKit', 'pricingBasis', 'price', 'currency', 'recordedDate'] as const;
/** `a` is the published record. Filling in an unknown vendor adds information, so it is allowed; replacing a known one is not. */
export const observationChanged = (a: PriceRecord, b: PriceRecord) => OBSERVATION_FIELDS.some((k) => a[k] !== b[k]) || (!!a.vendorId && a.vendorId !== b.vendorId);

export function makeId(table: TableName, rec: Record<string, unknown>, taken: (id: string) => boolean): string {
  const strip = (id: unknown) => String(id ?? '').replace(/^[a-z]+-/, '');
  const parts: unknown[] =
    table === 'events'
      ? [strip(rec.groupBuyId), rec.name]
      : table === 'pricing'
        ? [strip(rec.eventId), strip(rec.peptideId), `${rec.strength ?? ''}${rec.strengthUnit ?? ''}`]
        : table === 'testingRecords'
          ? [strip(rec.eventId), strip(rec.testingTypeId), strip(rec.peptideId)]
          : [rec.name];
  const base = [TABLES[table].idPrefix, ...parts.map((p) => slug(String(p ?? '')))].filter(Boolean).join('-');
  let id = base;
  for (let n = 2; taken(id); n++) id = `${base}-${n}`;
  return id;
}
