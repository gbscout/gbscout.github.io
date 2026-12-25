import { CALCULATED, toCsv } from './csv.ts';
import { TABLES, type Field } from './model.ts';
import type { TableName } from './types.ts';

function property(f: Field): Record<string, unknown> {
  const nullable = !f.required && f.kind !== 'bool' && f.kind !== 'strings';
  const type = (t: string) => (nullable ? [t, 'null'] : t);
  const about = { title: f.label, ...(f.help ? { description: f.help } : {}) };
  switch (f.kind) {
    case 'id':
      return { ...about, type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$' };
    case 'number':
    case 'integer':
      return { ...about, type: type(f.kind), ...(f.min === undefined ? {} : f.exclusive ? { exclusiveMinimum: f.min } : { minimum: f.min }) };
    case 'date':
      return { ...about, type: type('string'), format: 'date' };
    case 'url':
      return { ...about, type: type('string'), pattern: '^https?://' };
    case 'enum':
      return { ...about, type: type('string'), enum: nullable ? [...f.options!, null] : f.options };
    case 'bool':
      return { ...about, type: 'boolean' };
    case 'strings':
    case 'refs':
      return {
        ...about,
        ...(f.ref ? { $comment: `IDs from data/${TABLES[f.ref].file}. null means unknown; [] means documented as none.` } : {}),
        type: type('array'),
        items: { type: 'string', minLength: 1 },
        uniqueItems: true,
      };
    default:
      return { ...about, ...(f.ref ? { $comment: `ID from data/${TABLES[f.ref].file}` } : {}), type: type('string'), minLength: 1 };
  }
}

export function jsonSchema(t: TableName) {
  const def = TABLES[t];
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    title: `GBScout ${def.label.toLowerCase()}`,
    $comment: 'Generated from src/lib/model.ts by "npm run generate:schemas". Do not edit by hand.',
    type: 'array',
    items: {
      type: 'object',
      additionalProperties: false,
      required: def.fields.filter((f) => f.required).map((f) => f.name),
      properties: Object.fromEntries(def.fields.map((f) => [f.name, property(f)])),
    },
  };
}

const SAMPLE: Record<string, string> = {
  groupBuyId: 'Example Group',
  eventId: 'ev-example-round-1',
  peptideId: 'BPC-157',
  testingTypeId: 'M/P',
  laboratoryId: 'Example Lab',
  laboratoryIds: 'Example Lab | Second Lab',
  testingCovered: 'M/P | Endotoxins',
  aliases: 'EG | Example Buyers',
  abbreviations: 'EX1 | EX2',
  alternativeNames: 'Other name',
  vialsPerKit: '10',
  strength: '10',
  strengthUnit: 'mg',
  price: '60',
  website: 'https://example.com',
  reportUrl: 'https://example.com/report.pdf',
};

/** Header plus one example row, which the importer skips because its ID starts with EXAMPLE. */
export function csvTemplate(t: TableName): string {
  const fields = TABLES[t].fields.filter((f) => !f.hidden);
  const extra = t === 'pricing' ? [...CALCULATED] : [];
  const sample = fields.map((f) => {
    if (f.kind === 'id') return 'EXAMPLE (delete this row; leave id blank to create one)';
    if (f.name in SAMPLE) return SAMPLE[f.name];
    if (f.kind === 'date') return '2026-01-31';
    if (f.kind === 'enum') return String(f.initial ?? f.options![0]);
    if (f.name === 'name') return 'Example name';
    if (f.initial !== undefined) return String(f.initial);
    return '';
  });
  return toCsv([[...fields.map((f) => f.name), ...extra], [...sample, ...(extra.length ? ['100', '6', '0.6'] : [])]]);
}
