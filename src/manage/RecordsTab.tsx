import { useMemo, useState } from 'preact/hooks';
import { today } from '../lib/calc.ts';
import { applyChanges, findReferences, mergeEdits, observationChanged } from '../lib/changes.ts';
import { count } from '../lib/format.ts';
import { clearLimits } from '../lib/guarantees.ts';
import { TABLES, TABLE_NAMES } from '../lib/model.ts';
import type { AnyRecord, PriceRecord, TableName } from '../lib/types.ts';
import { validateDataset } from '../lib/validate.ts';
import { setParams } from '../router.ts';
import { draftDataset, edit, useStore } from '../store.ts';
import { DateText, DebouncedInput } from '../ui/base.tsx';
import { DataTable, type Column } from '../ui/table.tsx';
import { RecordForm } from './RecordForm.tsx';
import { ConfirmButton, TablePicker, describe, refOptions } from './shared.tsx';

const BULK_SKIP = ['id', 'name', 'price', 'strength', 'strengthUnit', 'vialsPerKit', 'pricingBasis', 'currency', 'recordedDate', 'revisionType', 'revisionOf', 'peptideId', 'reportUrl', 'organizer', 'website', 'telegram', 'discord', 'link'];

export function RecordsTab({ params }: { params: URLSearchParams }) {
  const s = useStore();
  const ds = draftDataset(s);
  const table = (TABLE_NAMES.find((t) => t === params.get('table')) ?? 'groupBuys') as TableName;
  const editing = params.get('edit');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(new Set<string>());
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const def = TABLES[table];
  const changes = s.changes[table];
  const rows = useMemo(() => {
    // Look names up once, so long price lists stay quick.
    const label = new Map<string, string>();
    const name = (t: TableName, id: unknown) => {
      const k = `${t}|${id}`;
      if (!label.has(k)) {
        const r = (ds[t] as unknown as AnyRecord[]).find((x) => x.id === id);
        label.set(k, r ? describe(ds, t, r) : String(id ?? ''));
      }
      return label.get(k)!;
    };
    return (ds[table] as unknown as AnyRecord[]).map((r) => ({
      r,
      title: table === 'pricing' ? `${name('peptides', r.peptideId)} ${r.strength} ${r.strengthUnit}` : table === 'testingRecords' ? `${name('testingTypes', r.testingTypeId)}${r.peptideId ? `, ${name('peptides', r.peptideId)}` : ''}` : String(r.name),
      detail: table === 'pricing' || table === 'testingRecords' ? name('events', r.eventId) : table === 'events' ? name('groupBuys', r.groupBuyId) : '',
      value: table === 'pricing' ? `${r.price} ${r.currency}` : String(r.status ?? ''),
    }));
  }, [ds, table]);
  type Row = (typeof rows)[0];
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? rows.filter((x) => words.every((w) => `${x.r.id} ${x.title} ${x.detail} ${x.value}`.toLowerCase().includes(w))) : rows;
  }, [rows, q]);

  const remove = (ids: string[]) => {
    const gone = new Set(ids);
    const used = ids.flatMap((id) => findReferences(ds, table, id)).filter((u) => !(u.table === table && gone.has(u.id)));
    if (used.length)
      return setMessage({
        bad: true,
        text: `Not deleted. ${count(used.length, 'other record')} still ${used.length === 1 ? 'uses' : 'use'} ${ids.length === 1 ? 'it' : 'these'}, starting with ${TABLES[used[0].table].label.toLowerCase()} ${used[0].id}.${table === 'groupBuys' ? ' Edit the organization and mark it as archived instead.' : ''}`,
      });
    edit([{ table, deletes: ids }]);
    setSelected(new Set());
    setMessage({ text: `Deleted ${count(ids.length, 'record')} in your draft.` });
  };
  const columns = useMemo<Column<Row>[]>(
    () => [
      {
        key: 'title',
        label: { pricing: 'Product', testingRecords: 'Test' }[table as string] ?? 'Name',
        sort: (x) => x.title,
        cell: (x) => (
          <button type="button" class="link" onClick={() => setParams({ edit: x.r.id })}>
            {x.title}
          </button>
        ),
      },
      ...(['pricing', 'testingRecords', 'events'].includes(table) ? [{ key: 'detail', label: table === 'events' ? 'Organization' : 'Event', sort: (x: Row) => x.detail, cell: (x: Row) => x.detail }] : []),
      ...(['pricing', 'testingRecords', 'events', 'groupBuys'].includes(table) ? [{ key: 'value', label: table === 'pricing' ? 'Price' : 'Status', sort: (x: Row) => (table === 'pricing' ? (x.r.price as number) : x.value), cell: (x: Row) => x.value }] : []),
      { key: 'draft', label: 'Draft', sort: (x) => (changes?.upserts[x.r.id] ? 0 : 1), cell: (x) => (changes?.upserts[x.r.id] ? (changes.base[x.r.id] === null ? 'New' : 'Edited') : '') },
      { key: 'updated', label: 'Updated', sort: (x) => x.r.lastUpdated, cell: (x) => <DateText value={x.r.lastUpdated} /> },
      { key: 'id', wide: true, label: 'ID', sort: (x) => x.r.id, cell: (x) => <code>{x.r.id}</code> },
    ],
    [table, changes],
  );

  if (editing !== null)
    return (
      <RecordForm
        key={`${table}|${editing}`}
        table={table}
        id={editing === 'new' ? null : editing}
        onDone={(text) => {
          setMessage(text ? { text } : null);
          setParams({ edit: null });
        }}
      />
    );
  return (
    <>
      <div class="filters">
        <div class="filter-row">
          <TablePicker
            value={table}
            onChange={(t) => {
              setSelected(new Set());
              setMessage(null);
              setParams({ table: t });
            }}
          />
          <label class="field">
            <span class="label">Find</span>
            <DebouncedInput type="search" value={q} onValue={setQ} />
          </label>
          <button type="button" class="btn primary" onClick={() => setParams({ edit: 'new' })}>
            Add {def.singular}
          </button>
        </div>
      </div>
      {message && (
        <div class={`callout ${message.bad ? 'error' : 'ok'}`} role="status">
          <p>{message.text}</p>
        </div>
      )}
      {selected.size > 0 && (
        <BulkEdit
          key={table}
          table={table}
          ids={[...selected]}
          onDelete={() => remove([...selected])}
          onResult={(text, bad) => {
            setMessage({ text, bad });
            if (!bad) setSelected(new Set());
          }}
        />
      )}
      <DataTable label={def.label} rows={shown} columns={columns} rowKey={(x) => x.r.id} initialSort={{ key: 'title' }} selection={{ selected, onChange: setSelected }} empty={q ? 'Nothing matches.' : `No ${def.label.toLowerCase()} yet. Add the first one above.`} />
    </>
  );
}

function BulkEdit({ table, ids, onDelete, onResult }: { table: TableName; ids: string[]; onDelete: () => void; onResult: (text: string, bad?: boolean) => void }) {
  const s = useStore();
  const ds = draftDataset(s);
  const fields = TABLES[table].fields.filter((f) => !f.hidden && !BULK_SKIP.includes(f.name) && f.kind !== 'strings' && f.kind !== 'refs' && f.kind !== 'counts' && !(table === 'pricing' && f.name === 'eventId'));
  const [name, setName] = useState(fields[0]?.name ?? '');
  const [value, setValue] = useState('');
  const f = fields.find((x) => x.name === name);
  const apply = () => {
    if (!f) return;
    const v = f.kind === 'bool' ? (value === 'true' ? true : undefined) : value.trim() === '' ? null : f.kind === 'number' || f.kind === 'integer' ? Number(value) : value.trim();
    const pick = new Set(ids);
    const upserts = (ds[table] as unknown as AnyRecord[]).filter((r) => pick.has(r.id)).map((r) => {
      const next = { ...r, [name]: v, lastUpdated: today() } as AnyRecord;
      return table === 'pricing' && !f.needs ? clearLimits(next) : next;
    });
    if (table === 'pricing') {
      const published = new Map(s.published.pricing.map((p) => [p.id, p]));
      const locked = upserts.find((r) => published.has(r.id) && observationChanged(published.get(r.id)!, r as unknown as PriceRecord));
      if (locked) return onResult(`Nothing was changed. ${locked.id} is already published with a different vendor. Open that record and save the change as a correction.`, true);
    }
    const next = applyChanges(ds, mergeEdits(ds, {}, [{ table, upserts }]));
    const errors = validateDataset(next).filter((i) => i.level === 'error' && i.table === table && pick.has(i.id));
    if (errors.length) return onResult(`Nothing was changed. ${errors[0].id}: ${errors[0].message}${errors.length > 1 ? ` ${count(errors.length - 1, 'more problem')}.` : ''}`, true);
    edit([{ table, upserts }]);
    onResult(`Updated ${count(upserts.length, 'record')} in your draft.`);
  };
  const options = f?.kind === 'enum' ? f.options!.map((o) => [o, f.optionLabels?.[o] ?? o]) : f?.kind === 'ref' ? refOptions(ds, f.ref!) : null;
  return (
    <Panelish title={`${count(ids.length, 'record')} selected`}>
      {f && (
        <>
          <label class="field">
            <span class="label">Set field</span>
            <select
              value={name}
              onChange={(e) => {
                setName(e.currentTarget.value);
                setValue('');
              }}
            >
              {fields.map((x) => (
                <option key={x.name} value={x.name}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          <label class="field">
            <span class="label">To</span>
            {f.kind === 'bool' ? (
              <select value={value} onChange={(e) => setValue(e.currentTarget.value)}>
                <option value="">No</option>
                <option value="true">Yes</option>
              </select>
            ) : options ? (
              <select value={value} onChange={(e) => setValue(e.currentTarget.value)}>
                <option value="">{f.required ? 'Choose' : 'Unknown'}</option>
                {options.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            ) : (
              <input type={(f.kind === 'date' ? 'date' : 'text') as 'text'} value={value} placeholder="Blank means unknown" onInput={(e) => setValue(e.currentTarget.value)} />
            )}
          </label>
          <button type="button" class="btn primary" disabled={f.required && !value} onClick={apply}>
            Apply to all selected
          </button>
        </>
      )}
      <ConfirmButton label="Delete selected" confirm={`Delete ${ids.length}`} onConfirm={onDelete} />
    </Panelish>
  );
}
const Panelish = ({ title, children }: { title: string; children: preact.ComponentChildren }) => (
  <section class="panel">
    <h2>{title}</h2>
    <div class="filter-row">{children}</div>
  </section>
);
