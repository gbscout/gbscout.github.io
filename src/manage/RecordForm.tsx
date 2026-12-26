import { useMemo, useState } from 'preact/hooks';
import { applyChanges, makeId, mergeEdits, observationChanged, stable } from '../lib/changes.ts';
import { feeInclusive, priceMetrics, today } from '../lib/calc.ts';
import { money, perMg } from '../lib/format.ts';
import { clearLimits } from '../lib/guarantees.ts';
import { TABLES, newRecord, type Field } from '../lib/model.ts';
import type { AnyRecord, Dataset, GbEvent, PriceRecord, RevisionType, TableName } from '../lib/types.ts';
import { validateDataset, type Issue } from '../lib/validate.ts';
import { draftDataset, edit, useStore } from '../store.ts';
import { Panel } from '../ui/base.tsx';
import { MultiSelect } from '../ui/filters.tsx';
import { refOptions } from './shared.tsx';

/** One number for each selected testing type. A blank one is unknown and is not stored. */
function CountsInput({ f, value, onChange, ds, keys }: { f: Field; value: Record<string, unknown> | null; onChange: (v: unknown) => void; ds: Dataset; keys: string[] }) {
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(value ?? {}).map(([k, v]) => [k, String(v)])));
  const change = (key: string, v: string) => {
    setText({ ...text, [key]: v });
    const { [key]: _, ...rest } = value ?? {};
    const next = v.trim() === '' ? rest : { ...rest, [key]: Number.isFinite(+v) ? +v : v };
    onChange(Object.keys(next).length ? next : null);
  };
  return (
    <fieldset class="counts">
      <legend class="label">{f.label} (optional)</legend>
      {keys.map((k) => (
        <label key={k}>
          <span>{(ds[f.ref!] as unknown as AnyRecord[]).find((r) => r.id === k)?.name as string}</span>
          <input inputMode="numeric" placeholder="Unknown" value={text[k] ?? ''} onInput={(e) => change(k, e.currentTarget.value)} />
        </label>
      ))}
      {!keys.length && <span class="hint">Select the testing covered first.</span>}
    </fieldset>
  );
}

export function FieldInput({ f, value, onChange, ds }: { f: Field; value: unknown; onChange: (v: unknown) => void; ds: Dataset }) {
  const id = `f-${f.name}`;
  // Keep what was typed until it parses, so "1." and bad input are not lost while editing.
  const [text, setText] = useState(value === null || value === undefined ? '' : Array.isArray(value) ? value.join(', ') : String(value));
  const change = (v: string) => {
    setText(v);
    if (v.trim() === '') onChange(f.kind === 'strings' ? [] : null);
    else if (f.kind === 'number' || f.kind === 'integer') onChange(Number.isFinite(+v) ? +v : v);
    else if (f.kind === 'strings') onChange([...new Set(v.split(',').map((s) => s.trim()).filter(Boolean))]);
    else onChange(v);
  };
  const label = f.required ? f.label : `${f.label} (optional)`;
  if (f.kind === 'refs') {
    const list = value as string[] | null;
    return (
      <>
        <label class="label" for={id}>
          {label}
        </label>
        <select id={id} value={list === null ? 'unknown' : list.length ? 'chosen' : 'none'} onChange={(e) => onChange(e.currentTarget.value === 'unknown' ? null : [])}>
          <option value="unknown">Unknown</option>
          <option value="none">None (documented)</option>
          {list !== null && list.length > 0 && <option value="chosen">Selected below</option>}
        </select>
        <MultiSelect label="Select" options={refOptions(ds, f.ref!)} value={list ?? []} unknown="Choose" onChange={(v) => onChange(v.length ? v : null)} />
      </>
    );
  }
  if (f.kind === 'ref' && f.ref !== 'pricing') {
    return (
      <>
        <MultiSelect single label={label} unknown={f.required ? 'Choose' : 'Unknown'} options={refOptions(ds, f.ref!)} value={value ? [value as string] : []} onChange={(v) => onChange(v[0] ?? null)} />
      </>
    );
  }
  if (f.kind === 'bool')
    return (
      <label class="check-field">
        <input type="checkbox" checked={!!value} onChange={() => onChange(value ? undefined : true)} /> {f.label}
      </label>
    );
  return (
    <>
      <label class="label" for={id}>
        {label}
      </label>
      {f.kind === 'enum' ? (
        <select id={id} value={(value as string) ?? ''} onChange={(e) => onChange(e.currentTarget.value || null)}>
          {!f.required && <option value="">Unknown</option>}
          {f.options!.map((o) => (
            <option key={o} value={o}>
              {f.optionLabels?.[o] ?? o}
            </option>
          ))}
        </select>
      ) : f.kind === 'text' ? (
        <textarea id={id} value={text} onInput={(e) => change(e.currentTarget.value)} />
      ) : (
        <input
          id={id}
          type={(f.kind === 'date' ? 'date' : 'text') as 'text'}
          inputMode={f.kind === 'number' ? 'decimal' : f.kind === 'integer' ? 'numeric' : undefined}
          value={text}
          onInput={(e) => change(e.currentTarget.value)}
        />
      )}
      {f.kind === 'strings' && <span class="hint">Separate {f.pattern ? 'file names' : 'names'} with commas.</span>}
    </>
  );
}

export function RecordForm({ table, id, onDone }: { table: TableName; id: string | null; onDone: (message: string | null) => void }) {
  const s = useStore();
  const ds = draftDataset(s);
  const def = TABLES[table];
  const original = useMemo(() => (id ? ((ds[table] as unknown as AnyRecord[]).find((r) => r.id === id) ?? null) : null), []);
  const [rec, setRec] = useState<AnyRecord>(() => original ?? newRecord(table));
  const [issues, setIssues] = useState<Issue[]>([]);
  const [treatAs, setTreatAs] = useState<RevisionType | ''>('');
  if (id && !original)
    return (
      <Panel title="Record not found">
        <p>
          <button type="button" class="link" onClick={() => onDone(null)}>
            Back to the list
          </button>
        </p>
      </Panel>
    );

  // A published price is history. Changing it adds a record instead of overwriting.
  const published = table === 'pricing' && s.published.pricing.find((p) => p.id === id);
  const revising = !!published && observationChanged(published, rec as unknown as PriceRecord);
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  const has = (i: string) => (ds[table] as unknown as AnyRecord[]).some((r) => r.id === i);

  const save = (accept: boolean) => {
    let next: AnyRecord = { ...rec, lastUpdated: today() };
    if (revising) {
      if (!treatAs) return setIssues([{ table, id: rec.id, level: 'error', field: 'price', message: 'Choose whether this is a price change or a correction.' }]);
      next = { ...next, id: makeId('pricing', next, has), revisionOf: id, revisionType: treatAs };
    } else if (!id) next.id = makeId(table, next, has);
    if (original && !revising && stable(original) === stable({ ...next, lastUpdated: original.lastUpdated })) return onDone(null);
    const candidate = applyChanges(ds, mergeEdits(ds, {}, [{ table, upserts: [next] }]));
    const before = new Set(validateDataset(ds).map((i) => `${i.table}|${i.id}|${i.message}`));
    const found = validateDataset(candidate).filter((i) => (i.table === table && i.id === next.id) || (i.level === 'error' && !before.has(`${i.table}|${i.id}|${i.message}`)));
    setIssues(found);
    if (found.some((i) => i.level === 'error') || (found.length && !accept)) return;
    edit([{ table, upserts: [next] }]);
    onDone(id ? `Saved ${next.id} to your draft.` : `Added ${next.id} to your draft.`);
  };
  const set = (name: string, v: unknown) => {
    setRec((r) => {
      const next = { ...r, [name]: v } as AnyRecord;
      // A test that is no longer covered cannot keep its variance vials.
      if (name === 'testingCovered' && r.announcedVarianceVials) {
        const kept = Object.entries(r.announcedVarianceVials).filter(([k]) => (v as string[] | null)?.includes(k));
        next.announcedVarianceVials = kept.length ? Object.fromEntries(kept) : null;
      }
      return table === 'pricing' ? clearLimits(next) : next;
    });
    if (warnings.length && !errors.length) setIssues([]);
  };
  const shown = def.fields.filter((f) => f.kind !== 'id' && (!f.hidden || (f.name === 'isDemo' && original?.isDemo)) && (!f.needs || rec[f.needs] === 'guaranteed') && !(revising && ['revisionType', 'revisionOf'].includes(f.name)));

  let calculated = null;
  if (table === 'pricing' && typeof rec.price === 'number' && typeof rec.strength === 'number') {
    const p = rec as unknown as PriceRecord;
    const m = priceMetrics(p);
    const ev = ds.events.find((e) => e.id === p.eventId) as GbEvent | undefined;
    const fees = ev ? feeInclusive(p, ev) : null;
    const show = (v: number | null, f = money) => (v === null ? 'not available' : f(v, p.currency || 'USD'));
    calculated = (
      <p class="callout">
        <span>
          Calculated: {m.totalMg === null ? 'total milligrams not available' : `${m.totalMg.toLocaleString('en-US')} mg per kit`}, {show(m.vialPrice)} per vial, {show(m.perMg, perMg)} per mg, {show(fees?.kitTotal ?? null)} per kit with fees on a one-kit order.
        </span>
      </p>
    );
  }
  const other = errors.filter((i) => !shown.some((f) => f.name === i.field) || i.table !== table);
  return (
    <Panel title={id ? `Edit ${def.singular}` : `Add ${def.singular}`} note={id ? <>ID <code>{id}</code> stays the same so that links keep working.</> : 'An ID is created when you save.'}>
      <form
        class="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save(warnings.length > 0 && !errors.length);
        }}
      >
        {shown.flatMap((f, i) => {
          const own = issues.filter((i) => i.field === f.name && i.table === table);
          return [
            f.group && f.group !== shown[i - 1]?.group && (
              <h3 key={f.group} class="wide">
                Vendor guarantees
              </h3>
            ),
            <div key={f.name} class={`field ${f.kind === 'text' ? 'wide' : ''} ${own.some((i) => i.level === 'error') ? 'invalid' : ''}`}>
              {f.kind === 'counts' ? (
                <CountsInput
                  key={((rec.testingCovered as string[] | null) ?? []).join()}
                  f={f}
                  value={rec[f.name] as Record<string, unknown> | null}
                  onChange={(v) => set(f.name, v)}
                  ds={ds}
                  keys={(rec.testingCovered as string[] | null) ?? []}
                />
              ) : (
                <FieldInput f={f} value={rec[f.name]} onChange={(v) => set(f.name, v)} ds={ds} />
              )}
              {f.help && <span class="hint">{f.help}</span>}
              {own.map((i) => (
                <span key={i.message} class={`problem ${i.level}`}>
                  {i.message}
                </span>
              ))}
            </div>,
          ];
        })}
        {revising && (
          <fieldset class="callout wide">
            <legend>This price is already published. How should the change be recorded?</legend>
            {(
              [
                ['price_change', 'The announced price changed.', 'Both prices stay in the history. Set the recorded date to when the new price appeared.'],
                ['correction', 'The earlier entry was a mistake.', 'The earlier entry stays visible, marked as an error, and is left out of averages.'],
              ] as const
            ).map(([v, a, b]) => (
              <label key={v} class="radio">
                <input type="radio" name="treat" checked={treatAs === v} onChange={() => setTreatAs(v)} />
                <span>
                  {a} <small>{b}</small>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {calculated && <div class="wide">{calculated}</div>}
        <div class="wide" role="alert">
          {errors.length > 0 && (
            <div class="callout error">
              <strong>Not saved. Fix the marked {errors.length === 1 ? 'field' : 'fields'} first.</strong>
              {other.map((i) => (
                <span key={i.message}>
                  {i.table !== table || i.id !== rec.id ? `${TABLES[i.table].label}, ${i.id}: ` : ''}
                  {i.message}
                </span>
              ))}
            </div>
          )}
          {!errors.length && warnings.length > 0 && (
            <div class="callout">
              <strong>Check before saving</strong>
              {warnings.map((i) => (
                <span key={i.message}>{i.message}</span>
              ))}
            </div>
          )}
        </div>
        <div class="actions wide">
          <button type="submit" class="btn primary">
            {warnings.length && !errors.length ? 'Save anyway' : 'Save to draft'}
          </button>
          <button type="button" class="btn" onClick={() => onDone(null)}>
            Cancel
          </button>
        </div>
      </form>
    </Panel>
  );
}
