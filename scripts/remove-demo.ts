/**
 * Deletes every record marked `isDemo`. Peptides and testing categories are real reference
 * entries and stay. Stops without writing if a real record still depends on a demo record.
 */
import { TABLES, TABLE_NAMES } from '../src/lib/model.ts';
import type { AnyRecord, Dataset, TableName } from '../src/lib/types.ts';
import { validateDataset } from '../src/lib/validate.ts';
import { readDataset, writeDataset } from './io.ts';

const ds = readDataset();
const out = { ...ds } as unknown as Record<TableName, AnyRecord[]>;
for (const t of TABLE_NAMES) out[t] = out[t].filter((r) => !r.isDemo);
const clean = out as unknown as Dataset;
const errors = validateDataset(clean).filter((i) => i.level === 'error');
if (errors.length) {
  for (const e of errors) console.error(`${TABLES[e.table].file} ${e.id}: ${e.message}`);
  console.error('\nNothing was removed. The records above still depend on demonstration data.');
  process.exit(1);
}
for (const t of TABLE_NAMES) console.log(`${TABLES[t].file}: removed ${ds[t].length - clean[t].length}, kept ${clean[t].length}`);
writeDataset(clean);
