/** Checks data/ against the JSON Schemas, then against the relationship and consistency rules. */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import { TABLES, TABLE_NAMES } from '../src/lib/model.ts';
import { validateDataset } from '../src/lib/validate.ts';
import { dataDir, readDataset, readRaw, root } from './io.ts';

const dir = process.argv[2] ? resolve(process.argv[2]) : dataDir;
const ajv = new Ajv({ allErrors: true, strict: true, strictTypes: false });
addFormats.default(ajv);
let errors = 0;
const fail = (message: string) => {
  errors++;
  console.error(`ERROR    ${message}`);
};

for (const t of TABLE_NAMES) {
  const { file } = TABLES[t];
  if (!existsSync(join(dir, file))) {
    fail(`${file} is missing.`);
    continue;
  }
  try {
    const rows = readRaw(t, dir);
    const ids = rows.map((r) => r.id);
    const check = ajv.compile(JSON.parse(readFileSync(join(root, 'schemas', file.replace('.json', '.schema.json')), 'utf8')));
    if (!check(rows))
      for (const e of check.errors!) {
        const index = /^\/(\d+)/.exec(e.instancePath)?.[1];
        fail(`${file} ${index === undefined ? '' : (ids[+index] ?? `record ${index}`)}: ${e.instancePath.replace(/^\/\d+/, '')} ${e.message}`);
      }
  } catch (e) {
    fail(`${file}: ${(e as Error).message}`);
  }
}
if (!errors) {
  let warnings = 0;
  for (const i of validateDataset(readDataset(dir))) {
    const line = `${TABLES[i.table].file} ${i.id}: ${i.message}`;
    if (i.level === 'error') fail(line);
    else {
      warnings++;
      console.warn(`warning  ${line}`);
    }
  }
  console.log(`${errors} errors, ${warnings} warnings.`);
}
if (errors) {
  console.error('\nThe data was not accepted. Fix the errors above and commit again.');
  process.exit(1);
}
