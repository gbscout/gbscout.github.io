import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TABLES, TABLE_NAMES, emptyDataset, normalizeRecord, serializeTable } from '../src/lib/model.ts';
import type { Dataset, TableName } from '../src/lib/types.ts';

export const root = resolve(import.meta.dirname, '..');
export const dataDir = join(root, 'data');

export const readRaw = (t: TableName, dir = dataDir): Record<string, unknown>[] => JSON.parse(readFileSync(join(dir, TABLES[t].file), 'utf8'));

export function readDataset(dir = dataDir): Dataset {
  const ds = emptyDataset() as unknown as Record<TableName, unknown[]>;
  for (const t of TABLE_NAMES) ds[t] = readRaw(t, dir).map((r) => normalizeRecord(t, r));
  return ds as unknown as Dataset;
}

export function writeDataset(ds: Dataset, dir = dataDir) {
  for (const t of TABLE_NAMES) writeFileSync(join(dir, TABLES[t].file), serializeTable(t, ds[t]));
}
