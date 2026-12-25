import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TABLES, TABLE_NAMES } from '../src/lib/model.ts';
import { csvTemplate, jsonSchema } from '../src/lib/schema.ts';
import { root } from './io.ts';

for (const t of TABLE_NAMES) {
  const base = TABLES[t].file.replace('.json', '');
  writeFileSync(join(root, 'schemas', `${base}.schema.json`), JSON.stringify(jsonSchema(t), null, 2) + '\n');
  writeFileSync(join(root, 'templates', `${base}.csv`), csvTemplate(t));
}
console.log('Wrote schemas/ and templates/.');
