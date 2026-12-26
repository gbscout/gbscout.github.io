/**
 * The single definition of every table and field. The JSON Schemas, CSV templates,
 * validation rules and data-entry forms are all derived from this file.
 */
import type { AnyRecord, Dataset, TableName } from './types.ts';

export type FieldKind =
  | 'id'
  | 'string'
  | 'text'
  | 'enum'
  | 'date'
  | 'number'
  | 'integer'
  | 'ref'
  | 'refs'
  | 'strings'
  /** Whole numbers keyed by the ID of a `ref` record. */
  | 'counts'
  | 'url'
  | 'bool';

export interface Field {
  name: string;
  label: string;
  kind: FieldKind;
  /** Must have a value. Everything else may be null, meaning unknown. */
  required?: boolean;
  options?: readonly string[];
  optionLabels?: Record<string, string>;
  ref?: TableName;
  help?: string;
  /** Smallest allowed value; with `exclusive`, the value must be greater. */
  min?: number;
  exclusive?: boolean;
  /** Largest allowed value. */
  max?: number;
  /** What each entry of a `strings` field must match, and how to say so in an error. */
  pattern?: string;
  patternHelp?: string;
  /** Value used for new records. */
  initial?: unknown;
  /** Shown together under one heading in forms. */
  group?: 'guarantees';
  /** The guarantee this limit belongs to. It may only be set when that field is "guaranteed". */
  needs?: string;
  /** Managed by the app, hidden from forms. */
  hidden?: boolean;
}

export interface TableDef {
  name: TableName;
  file: string;
  label: string;
  singular: string;
  idPrefix: string;
  fields: Field[];
}

export const EVENT_STATUSES = [
  'Announced',
  'Open',
  'Closed',
  'Awaiting Shipment',
  'Testing in Progress',
  'Awaiting Distribution',
  'Completed',
  'Cancelled',
  'Unknown',
] as const;

export const TESTING_STATUSES = [
  'Not Included',
  'Announced',
  'Submitted',
  'Results Published',
  'Cancelled',
  'Unknown',
] as const;

export const FEE_STRUCTURES = ['per_order', 'per_kit', 'per_vial', 'percentage', 'included', 'unknown'] as const;
export const FEE_LABELS: Record<string, string> = {
  per_order: 'Per order',
  per_kit: 'Per kit',
  per_vial: 'Per vial',
  percentage: 'Percentage of product price',
  included: 'Included in listed price',
  unknown: 'Unknown',
};

/** Flyers are image files in data/flyers, named in lowercase so links work on every system. */
export const FLYER_PATTERN = '^[a-z0-9][a-z0-9-]*\\.(webp|png|jpg|jpeg)$';

export const UNITS = ['mg', 'mcg', 'g', 'IU', 'mL'] as const;
const REVISION_LABELS = {
  initial: 'First observation',
  price_change: 'Price change (the announced price changed)',
  correction: 'Correction (the earlier entry was a mistake)',
};

const notes: Field = { name: 'notes', label: 'Notes', kind: 'text' };
const lastUpdated: Field = { name: 'lastUpdated', label: 'Last updated', kind: 'date', hidden: true };
const isDemo: Field = { name: 'isDemo', label: 'Demonstration record', kind: 'bool', hidden: true };
const source: Field = {
  name: 'sourceReference',
  label: 'Source reference',
  kind: 'string',
  help: 'A public link, or a short description of where this came from.',
};
const verification: Field = {
  name: 'verification',
  label: 'Verification',
  kind: 'enum',
  required: true,
  options: ['Documented', 'Unverified'],
  initial: 'Unverified',
  help: 'Choose Documented only when the source reference supports this record.',
};

const fee = (key: string, label: string): Field[] => [
  {
    name: `${key}FeeStructure`,
    label: `${label} fee structure`,
    kind: 'enum',
    required: true,
    options: FEE_STRUCTURES,
    optionLabels: FEE_LABELS,
    initial: 'unknown',
  },
  {
    name: `${key}FeeAmount`,
    label: `${label} fee amount`,
    kind: 'number',
    min: 0,
    help: 'Leave blank when unknown. Enter 0 only when the fee is documented as zero. For a percentage, enter 5 for 5%.',
  },
];

const guarantee = (key: string, label: string, help: string, yes = 'Guaranteed'): Field => ({
  name: `${key}Guarantee`,
  label,
  kind: 'enum',
  options: ['guaranteed', 'not_offered'],
  optionLabels: { guaranteed: yes, not_offered: 'Not offered (documented)' },
  group: 'guarantees',
  help,
});
const guarantees: Field[] = [
  guarantee('mass', 'Mass guarantee', 'What the vendor promises, not a test result. Leave as unknown when the source does not say.'),
  { name: 'massMinPercent', label: 'Minimum mass (% of label)', kind: 'number', min: 0, exclusive: true, needs: 'massGuarantee', group: 'guarantees', help: 'Enter 100 for at least the labeled amount, or 95 for a tolerance of 5% under. Leave blank when not stated.' },
  guarantee('purity', 'Purity guarantee', 'Leave as unknown when the source does not say.'),
  { name: 'purityMinPercent', label: 'Minimum purity (%)', kind: 'number', min: 0, exclusive: true, max: 100, needs: 'purityGuarantee', group: 'guarantees', help: 'Enter 99 for 99%. Leave blank when not stated.' },
  guarantee('endotoxin', 'Endotoxin guarantee', 'Leave as unknown when the source does not say.'),
  { name: 'endotoxinUnit', label: 'Endotoxin limit unit', kind: 'enum', options: ['EU/vial', 'EU/mg'], optionLabels: { 'EU/vial': 'EU per vial', 'EU/mg': 'EU per mg' }, needs: 'endotoxinGuarantee', group: 'guarantees', help: 'As stated by the vendor. The two are never converted.' },
  { name: 'endotoxinLimit', label: 'Maximum endotoxins (EU)', kind: 'number', min: 0, exclusive: true, needs: 'endotoxinGuarantee', group: 'guarantees', help: 'Leave blank when not stated.' },
  guarantee('dimer', 'HGH dimer guarantee', 'For human growth hormone. Leave as unknown for other products.'),
  { name: 'dimerMaxPercent', label: 'Maximum dimer (%)', kind: 'number', min: 0, max: 100, needs: 'dimerGuarantee', group: 'guarantees', help: 'Enter 2 for 2%. Leave blank when not stated.' },
  guarantee('reship', 'Reship if seized', 'Whether the vendor sends a replacement when a package is seized.', 'Offered'),
  { name: 'guaranteeTerms', label: 'Guarantee terms', kind: 'text', group: 'guarantees', help: 'Conditions, such as what the vendor does when a guarantee is missed, or how many reships are included.' },
];

export const TABLES: Record<TableName, TableDef> = {
  groupBuys: {
    name: 'groupBuys',
    file: 'group-buys.json',
    label: 'Group buy organizations',
    singular: 'organization',
    idPrefix: 'gb',
    fields: [
      { name: 'id', label: 'Group Buy ID', kind: 'id', required: true },
      { name: 'name', label: 'Group buy name', kind: 'string', required: true },
      { name: 'aliases', label: 'Alternative names or abbreviations', kind: 'strings' },
      { name: 'description', label: 'Description', kind: 'text' },
      { name: 'organizer', label: 'Group buy organizer', kind: 'string', help: 'The public name or handle the organizer uses. Never a private legal name.' },
      { name: 'website', label: 'Website', kind: 'url', help: 'Full link, starting with https://.' },
      { name: 'telegram', label: 'Telegram', kind: 'url', help: 'Public channel or group link, such as https://t.me/example.' },
      { name: 'discord', label: 'Discord', kind: 'url', help: 'Public invite link, such as https://discord.gg/example.' },
      { name: 'dateAdded', label: 'Date added', kind: 'date' },
      {
        name: 'status',
        label: 'Status',
        kind: 'enum',
        required: true,
        options: ['Active', 'Inactive', 'Unknown'],
        initial: 'Unknown',
      },
      { name: 'archived', label: 'Archived', kind: 'bool', help: 'Archived organizations stay in the data but are hidden from the default list.' },
      source,
      verification,
      notes,
      lastUpdated,
      isDemo,
    ],
  },
  events: {
    name: 'events',
    file: 'events.json',
    label: 'Events',
    singular: 'event',
    idPrefix: 'ev',
    fields: [
      { name: 'id', label: 'Event ID', kind: 'id', required: true },
      { name: 'groupBuyId', label: 'Group buy organization', kind: 'ref', ref: 'groupBuys', required: true },
      { name: 'name', label: 'Event name', kind: 'string', required: true },
      { name: 'status', label: 'Event status', kind: 'enum', required: true, options: EVENT_STATUSES, initial: 'Unknown' },
      { name: 'link', label: 'Link', kind: 'url', help: 'Public page for this event. Full link, starting with https://.' },
      { name: 'scheduledStart', label: 'Scheduled start date', kind: 'date', help: 'Originally announced opening date.' },
      { name: 'scheduledEnd', label: 'Scheduled end date', kind: 'date', help: 'Originally announced closing date.' },
      { name: 'actualStart', label: 'Actual start date', kind: 'date' },
      { name: 'actualEnd', label: 'Actual end date', kind: 'date' },
      { name: 'completionDate', label: 'Completion date', kind: 'date', help: 'Date fulfillment was completed.' },
      { name: 'feeCurrency', label: 'Fee currency', kind: 'string', required: true, initial: 'USD', help: 'Three-letter code, such as USD.' },
      ...fee('shipping', 'Shipping'),
      ...fee('admin', 'Admin'),
      ...fee('testing', 'Testing'),
      {
        name: 'laboratoryIds',
        label: 'Testing laboratories',
        kind: 'refs',
        ref: 'laboratories',
        help: 'Keep "Unknown" when not announced. Choose "None" only when documented.',
      },
      {
        name: 'testingCovered',
        label: 'Testing covered (announced)',
        kind: 'refs',
        ref: 'testingTypes',
        help: 'What was announced for this event. Completed tests go in Testing records.',
      },
      {
        name: 'announcedVarianceVials',
        label: 'Variance vials per test (announced)',
        kind: 'counts',
        ref: 'testingTypes',
        min: 0,
        help: 'Extra vials on top of the 1 vial each test uses by default. Enter 1 when a variance vial is mentioned without a number. Leave blank when unknown. Enter 0 only when documented as none.',
      },
      {
        name: 'flyers',
        label: 'Flyers',
        kind: 'strings',
        pattern: FLYER_PATTERN,
        patternHelp: 'an image file name in lowercase letters, numbers and hyphens, such as my-event-flyer.webp',
        help: 'File names of images in the data/flyers folder on GitHub, in display order. Upload the images there first, without personal details in them.',
      },
      source,
      verification,
      notes,
      lastUpdated,
      isDemo,
    ],
  },
  peptides: {
    name: 'peptides',
    file: 'peptides.json',
    label: 'Peptides',
    singular: 'peptide',
    idPrefix: 'pep',
    fields: [
      { name: 'id', label: 'Peptide ID', kind: 'id', required: true },
      { name: 'name', label: 'Full peptide name', kind: 'string', required: true },
      { name: 'abbreviations', label: 'Abbreviations', kind: 'strings' },
      { name: 'alternativeNames', label: 'Alternative names', kind: 'strings' },
      { name: 'measurementUnit', label: 'Measurement unit', kind: 'enum', required: true, options: UNITS, initial: 'mg' },
      notes,
      lastUpdated,
      isDemo,
    ],
  },
  pricing: {
    name: 'pricing',
    file: 'pricing.json',
    label: 'Pricing records',
    singular: 'pricing record',
    idPrefix: 'pr',
    fields: [
      { name: 'id', label: 'Pricing Record ID', kind: 'id', required: true },
      { name: 'eventId', label: 'Event', kind: 'ref', ref: 'events', required: true },
      { name: 'peptideId', label: 'Peptide', kind: 'ref', ref: 'peptides', required: true },
      { name: 'vendorId', label: 'Vendor', kind: 'ref', ref: 'vendors', help: 'Who supplies this product. Leave as unknown when the source does not say.' },
      { name: 'strength', label: 'Strength per vial', kind: 'number', required: true, min: 0, exclusive: true },
      { name: 'strengthUnit', label: 'Strength unit', kind: 'enum', required: true, options: UNITS, initial: 'mg' },
      { name: 'vialsPerKit', label: 'Vials per kit', kind: 'integer', min: 1, initial: 10, help: 'Leave blank when unknown.' },
      {
        name: 'kitSizeSource',
        label: 'Kit size is',
        kind: 'enum',
        options: ['stated', 'assumed'],
        optionLabels: { stated: 'Stated by the source', assumed: 'Assumed (the usual kit size)' },
        help: 'Choose Assumed when the source does not print the kit size. The site then marks it beside the price.',
      },
      {
        name: 'pricingBasis',
        label: 'Pricing basis',
        kind: 'enum',
        required: true,
        options: ['per_kit', 'per_vial', 'per_gram'],
        optionLabels: { per_kit: 'Per kit', per_vial: 'Per vial', per_gram: 'Per gram (raw powder)' },
        initial: 'per_kit',
        help: 'For raw powder sold per gram, enter a strength of 1 g and leave vials per kit blank.',
      },
      { name: 'price', label: 'Listed price', kind: 'number', required: true, min: 0 },
      { name: 'currency', label: 'Currency', kind: 'string', required: true, initial: 'USD', help: 'Three-letter code, such as USD.' },
      { name: 'recordedDate', label: 'Price recorded date', kind: 'date', required: true, help: 'Date the price was observed.' },
      {
        name: 'revisionType',
        label: 'Revision type',
        kind: 'enum',
        required: true,
        options: ['initial', 'price_change', 'correction'],
        optionLabels: REVISION_LABELS,
        initial: 'initial',
      },
      { name: 'revisionOf', label: 'Revises pricing record', kind: 'ref', ref: 'pricing', help: 'ID of the earlier record this one replaces.' },
      ...guarantees,
      source,
      verification,
      notes,
      lastUpdated,
      isDemo,
    ],
  },
  vendors: {
    name: 'vendors',
    file: 'vendors.json',
    label: 'Vendors',
    singular: 'vendor',
    idPrefix: 'vn',
    fields: [
      { name: 'id', label: 'Vendor ID', kind: 'id', required: true },
      { name: 'name', label: 'Vendor name', kind: 'string', required: true },
      { name: 'aliases', label: 'Alternative names or abbreviations', kind: 'strings' },
      notes,
      lastUpdated,
      isDemo,
    ],
  },
  laboratories: {
    name: 'laboratories',
    file: 'laboratories.json',
    label: 'Testing laboratories',
    singular: 'laboratory',
    idPrefix: 'lab',
    fields: [
      { name: 'id', label: 'Laboratory ID', kind: 'id', required: true },
      { name: 'name', label: 'Laboratory name', kind: 'string', required: true },
      { name: 'abbreviations', label: 'Abbreviations', kind: 'strings' },
      { name: 'country', label: 'Country', kind: 'string' },
      { name: 'website', label: 'Public website', kind: 'url' },
      notes,
      lastUpdated,
      isDemo,
    ],
  },
  testingTypes: {
    name: 'testingTypes',
    file: 'testing-types.json',
    label: 'Testing categories',
    singular: 'testing category',
    idPrefix: 'tt',
    fields: [
      { name: 'id', label: 'Testing category ID', kind: 'id', required: true },
      { name: 'name', label: 'Name', kind: 'string', required: true },
      { name: 'abbreviation', label: 'Abbreviation', kind: 'string' },
      { name: 'description', label: 'Description', kind: 'text' },
      notes,
      lastUpdated,
      isDemo,
    ],
  },
  testingRecords: {
    name: 'testingRecords',
    file: 'testing-records.json',
    label: 'Testing records',
    singular: 'testing record',
    idPrefix: 'tr',
    fields: [
      { name: 'id', label: 'Testing Record ID', kind: 'id', required: true },
      { name: 'eventId', label: 'Event', kind: 'ref', ref: 'events', required: true },
      { name: 'testingTypeId', label: 'Testing type', kind: 'ref', ref: 'testingTypes', required: true },
      { name: 'status', label: 'Testing status', kind: 'enum', required: true, options: TESTING_STATUSES, initial: 'Unknown' },
      { name: 'peptideId', label: 'Peptide', kind: 'ref', ref: 'peptides', help: 'Leave blank when the product tested is not known.' },
      { name: 'strength', label: 'Strength per vial', kind: 'number', min: 0, exclusive: true },
      { name: 'strengthUnit', label: 'Strength unit', kind: 'enum', options: UNITS },
      { name: 'batch', label: 'Batch', kind: 'string' },
      { name: 'laboratoryId', label: 'Testing laboratory', kind: 'ref', ref: 'laboratories' },
      { name: 'varianceVials', label: 'Variance vials', kind: 'integer', min: 0, help: 'Extra vials on top of the 1 vial a test uses by default. Leave blank when unknown. Enter 0 only when documented as none.' },
      { name: 'dateSubmitted', label: 'Date submitted', kind: 'date' },
      { name: 'dateResultsPublished', label: 'Date results published', kind: 'date' },
      { name: 'reportUrl', label: 'COA or report URL', kind: 'url' },
      source,
      verification,
      notes,
      lastUpdated,
      isDemo,
    ],
  },
};

export const TABLE_NAMES = Object.keys(TABLES) as TableName[];

export const emptyDataset = (): Dataset => ({
  groupBuys: [],
  events: [],
  peptides: [],
  pricing: [],
  vendors: [],
  laboratories: [],
  testingTypes: [],
  testingRecords: [],
});

export const getField = (table: TableName, name: string) => TABLES[table].fields.find((f) => f.name === name);

/** Fill in absent keys so the rest of the app never meets `undefined`. Absent means unknown. */
export function normalizeRecord(table: TableName, raw: Record<string, unknown>): AnyRecord {
  const out: Record<string, unknown> = { ...raw };
  for (const f of TABLES[table].fields) {
    if (out[f.name] !== undefined && out[f.name] !== '') continue;
    if (f.kind === 'strings') out[f.name] = [];
    else if (f.kind === 'bool') delete out[f.name];
    else out[f.name] = null;
  }
  return out as AnyRecord;
}

export function newRecord(table: TableName): AnyRecord {
  const raw: Record<string, unknown> = { id: '' };
  for (const f of TABLES[table].fields) if (f.initial !== undefined) raw[f.name] = f.initial;
  return normalizeRecord(table, raw);
}

/** Stable field order keeps Git diffs small. */
export function serializeTable(table: TableName, records: readonly unknown[]): string {
  const names = TABLES[table].fields.map((f) => f.name);
  const ordered = records.map((r) => {
    const rec = r as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const n of names) if (rec[n] !== undefined) out[n] = rec[n];
    for (const n of Object.keys(rec)) if (!(n in out) && rec[n] !== undefined) out[n] = rec[n];
    return out;
  });
  return JSON.stringify(ordered, null, 2) + '\n';
}
