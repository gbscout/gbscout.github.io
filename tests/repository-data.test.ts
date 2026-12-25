import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { readDataset, readRaw, root } from '../scripts/io.ts';
import { buildDb } from '../src/lib/db.ts';
import { TABLES, TABLE_NAMES } from '../src/lib/model.ts';
import { csvTemplate, jsonSchema } from '../src/lib/schema.ts';
import type { Dataset } from '../src/lib/types.ts';
import { validateDataset } from '../src/lib/validate.ts';
import { fixture, price } from './helpers.ts';

const ajv = new Ajv({ strictTypes: false });
addFormats.default(ajv);

describe('files in the repository', () => {
  it.each(TABLE_NAMES)('%s: schema, template and data agree with the model', (t) => {
    const base = TABLES[t].file.replace('.json', '');
    const schema = JSON.parse(readFileSync(join(root, 'schemas', `${base}.schema.json`), 'utf8'));
    expect(schema, 'run "npm run generate:schemas"').toEqual(JSON.parse(JSON.stringify(jsonSchema(t))));
    expect(readFileSync(join(root, 'templates', `${base}.csv`), 'utf8')).toBe(csvTemplate(t));
    expect(ajv.validate(schema, readRaw(t))).toBe(true);
  });
  it('has no validation errors', () => {
    expect(validateDataset(readDataset()).filter((i) => i.level === 'error')).toEqual([]);
  });
  it('stays valid when every demonstration record is removed', () => {
    const ds = readDataset() as unknown as Record<string, { isDemo?: boolean }[]>;
    for (const t of TABLE_NAMES) ds[t] = ds[t].filter((r) => !r.isDemo);
    expect(validateDataset(ds as unknown as Dataset).filter((i) => i.level === 'error')).toEqual([]);
  });
});

describe('scale', () => {
  it('indexes and validates 40,000 prices across 2,000 events quickly', () => {
    // Uses its own records, so it still runs after the demonstration data is removed.
    const ds = fixture({ pricing: [price({})] });
    const { events, pricing } = ds;
    const big: Dataset = { ...ds, events: [], pricing: [] };
    for (let i = 0; i < 2000; i++) big.events.push({ ...events[0], id: `ev-${i}`, name: `Big ${i}` });
    for (let i = 0; i < 40000; i++)
      big.pricing.push({ ...pricing[0], id: `pr-${i}`, eventId: `ev-${i % 2000}`, strength: 1 + Math.floor(i / 2000), revisionOf: null, revisionType: 'initial' });
    const start = performance.now();
    expect(buildDb(big).prices).toHaveLength(40000);
    validateDataset(big);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
