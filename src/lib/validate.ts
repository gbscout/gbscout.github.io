/** Validation shared by the data editor in the browser and the check that runs on GitHub. */
import { isMassUnit, parseDate, today } from './calc.ts';
import { TABLES, TABLE_NAMES, type Field } from './model.ts';
import { looksLikeTypo, nameKey, safeUrl } from './text.ts';
import type { AnyRecord, Dataset, PriceRecord, TableName } from './types.ts';

export interface Issue {
  table: TableName;
  id: string;
  field?: string;
  level: 'error' | 'warning';
  message: string;
}

export const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const EMAIL = /[\w.+-]+@[\w-]+\.[a-z]{2,}/i;

function checkField(f: Field, v: unknown): string | null {
  if (v === null || v === undefined || v === '') return f.required ? `${f.label} is required.` : null;
  switch (f.kind) {
    case 'id':
      return typeof v === 'string' && ID_PATTERN.test(v)
        ? null
        : `${f.label} may contain only lowercase letters, numbers and hyphens.`;
    case 'number':
    case 'integer':
      if (typeof v !== 'number' || !Number.isFinite(v)) return `${f.label} must be a number.`;
      if (f.kind === 'integer' && !Number.isInteger(v)) return `${f.label} must be a whole number.`;
      if (f.min !== undefined && (f.exclusive ? v <= f.min : v < f.min))
        return f.exclusive
          ? `${f.label} must be greater than ${f.min}.`
          : f.min === 0
            ? `${f.label} cannot be negative.`
            : `${f.label} must be at least ${f.min}.`;
      return null;
    case 'date':
      return typeof v === 'string' && parseDate(v) !== null
        ? null
        : `${f.label} must be a real date written as YYYY-MM-DD (got "${String(v)}").`;
    case 'enum':
      return f.options!.includes(v as string)
        ? null
        : `${f.label} must be one of: ${f.options!.join(', ')} (got "${String(v)}").`;
    case 'url':
      return typeof v === 'string' && safeUrl(v) ? null : `${f.label} must be a full link starting with https:// or http://.`;
    case 'bool':
      return typeof v === 'boolean' ? null : `${f.label} must be true or false.`;
    case 'strings':
    case 'refs':
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !x.trim())) return `${f.label} must be a list of text values.`;
      return new Set(v).size === v.length ? null : `${f.label} lists the same value twice.`;
    default:
      if (typeof v !== 'string') return `${f.label} must be text.`;
      return v.trim() ? null : `${f.label} cannot be blank spaces.`;
  }
}

export const priceSeriesKey = (p: Pick<PriceRecord, 'eventId' | 'peptideId' | 'strength' | 'strengthUnit' | 'vialsPerKit' | 'pricingBasis' | 'currency'>) =>
  [p.eventId, p.peptideId, p.strength, p.strengthUnit, p.vialsPerKit, p.pricingBasis, p.currency].join('|');

export function validateDataset(ds: Dataset, now = today()): Issue[] {
  const issues: Issue[] = [];
  const add = (table: TableName, r: { id?: unknown }, level: Issue['level'], message: string, field?: string) =>
    issues.push({ table, id: typeof r.id === 'string' && r.id ? r.id : '(no ID)', level, message, field });

  const ids = {} as Record<TableName, Map<string, AnyRecord>>;
  for (const t of TABLE_NAMES) {
    ids[t] = new Map();
    for (const r of ds[t] as unknown as AnyRecord[]) {
      if (ids[t].has(r.id)) add(t, r, 'error', `Duplicate ID "${r.id}".`, 'id');
      else ids[t].set(r.id, r);
    }
  }

  // Field-level checks and relationships
  const broken = new Set<unknown>();
  for (const t of TABLE_NAMES) {
    const def = TABLES[t];
    const known = new Set(def.fields.map((f) => f.name));
    for (const r of ds[t] as unknown as AnyRecord[]) {
      for (const f of def.fields) {
        const v = r[f.name];
        const problem = checkField(f, v);
        if (problem) {
          add(t, r, 'error', problem, f.name);
          broken.add(r);
          continue;
        }
        if (v === null || v === undefined) continue;
        if (f.ref) {
          for (const id of Array.isArray(v) ? v : [v])
            if (!ids[f.ref].has(id as string))
              add(t, r, 'error', `${f.label} refers to "${id}", which is not in ${TABLES[f.ref].label.toLowerCase()}.`, f.name);
        }
        if ((f.kind === 'string' || f.kind === 'text') && EMAIL.test(v as string))
          add(t, r, 'error', `${f.label} contains an email address. Do not publish personal contact details.`, f.name);
      }
      for (const key of Object.keys(r)) if (!known.has(key)) add(t, r, 'error', `Unknown field "${key}".`, key);
      for (const c of ['currency', 'feeCurrency'])
        if (typeof r[c] === 'string' && !/^[A-Z]{3}$/.test(r[c])) add(t, r, 'error', 'Currency must be a three-letter code such as USD.', c);
    }
  }
  const ok = <T extends { id: string }>(rows: T[]) => rows.filter((r) => !broken.has(r));

  // Duplicate names, including abbreviations and alternative names
  const names = (t: TableName, rows: { id: string }[], list: (r: never) => string[]) => {
    const seen = new Map<string, { id: string; name: string }>();
    const mains: { key: string; r: { id: string }; name: string }[] = [];
    for (const r of rows) {
      const all = list(r as never).filter(Boolean);
      for (const n of all) {
        const key = nameKey(n);
        const prior = seen.get(key);
        if (prior && prior.id !== r.id)
          add(t, r, 'error', `"${n}" is already used by "${prior.name}" (${prior.id}). This looks like a duplicate.`, 'name');
        else seen.set(key, { id: r.id, name: all[0] });
      }
      mains.push({ key: nameKey(all[0] ?? ''), r, name: all[0] });
    }
    for (let i = 0; i < mains.length; i++)
      for (let j = 0; j < i; j++)
        if (looksLikeTypo(mains[i].key, mains[j].key))
          add(t, mains[i].r, 'warning', `"${mains[i].name}" is spelled almost like "${mains[j].name}". Check that it is not a duplicate.`, 'name');
  };
  names('peptides', ok(ds.peptides), (r: Dataset['peptides'][0]) => [r.name, ...r.abbreviations, ...r.alternativeNames]);
  names('groupBuys', ok(ds.groupBuys), (r: Dataset['groupBuys'][0]) => [r.name, ...r.aliases]);
  names('laboratories', ok(ds.laboratories), (r: Dataset['laboratories'][0]) => [r.name, ...r.abbreviations]);
  names('testingTypes', ok(ds.testingTypes), (r: Dataset['testingTypes'][0]) => [r.name, r.abbreviation ?? '']);

  // Events
  const eventNames = new Map<string, string>();
  const eventDates = new Map<string, string>();
  for (const e of ok(ds.events)) {
    const nk = `${e.groupBuyId}|${nameKey(e.name)}`;
    if (eventNames.has(nk)) add('events', e, 'error', `This organization already has an event named "${e.name}" (${eventNames.get(nk)}).`, 'name');
    else eventNames.set(nk, e.id);
    const start = e.actualStart ?? e.scheduledStart;
    if (start) {
      const dk = `${e.groupBuyId}|${start}`;
      if (eventDates.has(dk)) add('events', e, 'warning', `This organization has another event starting on ${start} (${eventDates.get(dk)}).`, 'scheduledStart');
      else eventDates.set(dk, e.id);
    }
    const order = (a: string | null, b: string | null, field: string, message: string, level: Issue['level'] = 'error') => {
      if (a && b && b < a) add('events', e, level, `${message} (${b} is before ${a}).`, field);
    };
    order(e.scheduledStart, e.scheduledEnd, 'scheduledEnd', 'Scheduled end is before scheduled start');
    order(e.actualStart, e.actualEnd, 'actualEnd', 'Actual end is before actual start');
    order(e.actualStart, e.completionDate, 'completionDate', 'Completion is before the event opened');
    order(e.actualEnd, e.completionDate, 'completionDate', 'Completion is before the event closed');
    for (const f of ['actualStart', 'actualEnd', 'completionDate'] as const)
      if (e[f] && e[f]! > now) add('events', e, 'warning', `${TABLES.events.fields.find((x) => x.name === f)!.label} is in the future.`, f);
    if (e.completionDate && e.status !== 'Completed') add('events', e, 'warning', `A completion date is set but the status is "${e.status}".`, 'status');
    if (e.status === 'Completed' && !e.completionDate) add('events', e, 'warning', 'Status is Completed but the completion date is unknown.', 'completionDate');
    if (e.status === 'Announced' && e.actualStart && e.actualStart <= now) add('events', e, 'warning', 'Status is Announced but the event has an actual start date.', 'status');
    if (e.status === 'Open' && e.actualEnd) add('events', e, 'warning', 'Status is Open but the event has an actual end date.', 'status');
    for (const k of ['shipping', 'admin', 'testing'] as const) {
      const structure = e[`${k}FeeStructure`];
      const amount = e[`${k}FeeAmount`];
      const field = `${k}FeeAmount`;
      if (structure === 'unknown' && amount !== null) add('events', e, 'error', `The ${k} fee has an amount but its structure is unknown. Choose how it is charged.`, field);
      if (structure === 'included' && amount !== null) add('events', e, 'error', `The ${k} fee is included in the listed price, so its amount must be blank.`, field);
      if (structure === 'percentage' && amount !== null && amount > 100) add('events', e, 'warning', `The ${k} fee is over 100%.`, field);
    }
  }

  // Pricing
  const peptides = ids.peptides;
  const observations = new Map<string, string>();
  const successor = new Map<string, string>();
  const openSeries = new Map<string, PriceRecord>();
  const pricing = ok(ds.pricing);
  for (const p of pricing) {
    const key = `${priceSeriesKey(p)}|${p.price}|${p.recordedDate}`;
    const dup = observations.get(key);
    if (dup) add('pricing', p, 'error', `Duplicate of ${dup}: same event, peptide, strength, kit, price and date.`, 'price');
    else observations.set(key, p.id);

    const unit = peptides.get(p.peptideId)?.measurementUnit as string | undefined;
    if (unit && isMassUnit(unit) !== isMassUnit(p.strengthUnit))
      add('pricing', p, 'warning', `Strength is in ${p.strengthUnit} but this peptide is normally measured in ${unit}. No conversion is applied.`, 'strengthUnit');
    if (p.pricingBasis === 'per_gram') {
      if (p.strength !== 1 || p.strengthUnit !== 'g') add('pricing', p, 'error', 'A price per gram needs a strength of 1 g.', 'strength');
      if (p.vialsPerKit !== null) add('pricing', p, 'error', 'A price per gram has no kit. Leave vials per kit blank.', 'vialsPerKit');
    }
    if (p.price === 0) add('pricing', p, 'warning', 'Listed price is 0. Remove the record if the price is unknown.', 'price');
    if (p.recordedDate > now) add('pricing', p, 'warning', 'Price recorded date is in the future.', 'recordedDate');

    if (p.revisionType === 'initial' && p.revisionOf) add('pricing', p, 'error', 'A first observation cannot revise another record.', 'revisionOf');
    if (p.revisionType !== 'initial' && !p.revisionOf) add('pricing', p, 'error', 'Choose which earlier record this one revises.', 'revisionOf');
    if (p.revisionOf) {
      const prev = ids.pricing.get(p.revisionOf) as unknown as PriceRecord | undefined;
      if (successor.has(p.revisionOf)) add('pricing', p, 'error', `${p.revisionOf} is already revised by ${successor.get(p.revisionOf)}. Revise that one instead.`, 'revisionOf');
      else successor.set(p.revisionOf, p.id);
      if (prev) {
        if (prev.id === p.id) add('pricing', p, 'error', 'A record cannot revise itself.', 'revisionOf');
        if (p.revisionType === 'price_change' && prev.eventId !== p.eventId) add('pricing', p, 'error', 'A price change must belong to the same event as the record it revises.', 'revisionOf');
        if (p.revisionType === 'price_change' && (prev.peptideId !== p.peptideId || prev.strength !== p.strength || prev.strengthUnit !== p.strengthUnit))
          add('pricing', p, 'error', 'A price change must be for the same peptide and strength.', 'revisionOf');
        if (p.revisionType === 'price_change' && prev.recordedDate > p.recordedDate) add('pricing', p, 'error', `A price change cannot be dated before the record it revises (${prev.recordedDate}).`, 'recordedDate');
      }
    }
  }
  // Loops in the revision chain
  for (const p of pricing) {
    const seen = new Set([p.id]);
    let cur = p.revisionOf;
    while (cur && cur !== p.id && !seen.has(cur)) {
      seen.add(cur);
      cur = (ids.pricing.get(cur)?.revisionOf as string | null) ?? null;
    }
    if (cur === p.id && p.revisionOf !== p.id) add('pricing', p, 'error', 'This revision chain loops back to itself.', 'revisionOf');
  }
  for (const p of pricing) {
    if (successor.has(p.id)) continue;
    const other = openSeries.get(priceSeriesKey(p));
    if (other) add('pricing', p, 'warning', `Same product as ${other.id} in this event. If the price changed, link them as a revision.`, 'revisionOf');
    else openSeries.set(priceSeriesKey(p), p);
  }

  // Testing records
  const tests = new Map<string, string>();
  for (const r of ok(ds.testingRecords)) {
    const key = [r.eventId, r.testingTypeId, r.peptideId, r.strength, r.strengthUnit, r.batch, r.laboratoryId].join('|');
    if (tests.has(key)) add('testingRecords', r, 'error', `Duplicate of ${tests.get(key)}: same event, product, batch, laboratory and testing type.`);
    else tests.set(key, r.id);
    if (r.dateSubmitted && r.dateResultsPublished && r.dateResultsPublished < r.dateSubmitted)
      add('testingRecords', r, 'error', 'Results are dated before the sample was submitted.', 'dateResultsPublished');
    if (r.strength !== null && !r.strengthUnit) add('testingRecords', r, 'error', 'Choose a unit for the strength.', 'strengthUnit');
    if (r.strength !== null && !r.peptideId) add('testingRecords', r, 'error', 'A strength needs a peptide.', 'peptideId');
    if (r.status === 'Results Published' && !r.reportUrl)
      add('testingRecords', r, 'warning', 'Results are marked as published without a report link, so they show as reported but not documented.', 'reportUrl');
    if (r.status !== 'Results Published' && (r.reportUrl || r.dateResultsPublished))
      add('testingRecords', r, 'warning', `A report or publication date is set but the status is "${r.status}".`, 'status');
    const ev = ids.events.get(r.eventId);
    if (ev && !broken.has(ev)) {
      if (r.laboratoryId && Array.isArray(ev.laboratoryIds) && !ev.laboratoryIds.includes(r.laboratoryId))
        add('testingRecords', r, 'warning', 'This laboratory is not listed on the event.', 'laboratoryId');
    }
  }
  return issues;
}
