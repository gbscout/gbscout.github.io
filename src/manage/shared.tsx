import { useState } from 'preact/hooks';
import { TABLES, TABLE_NAMES } from '../lib/model.ts';
import type { AnyRecord, Dataset, TableName } from '../lib/types.ts';
import type { Option } from '../ui/filters.tsx';

export const TablePicker = ({ value, onChange, label = 'Table' }: { value: TableName; onChange: (t: TableName) => void; label?: string }) => (
  <label class="field">
    <span class="label">{label}</span>
    <select value={value} onChange={(e) => onChange(e.currentTarget.value as TableName)}>
      {TABLE_NAMES.map((t) => (
        <option key={t} value={t}>
          {TABLES[t].label}
        </option>
      ))}
    </select>
  </label>
);

const nameOf = (ds: Dataset, t: TableName, id: unknown) => (ds[t] as unknown as AnyRecord[]).find((r) => r.id === id)?.name as string | undefined;

/** A readable name for any record. */
export function describe(ds: Dataset, table: TableName, r: AnyRecord): string {
  if (table === 'events') return `${nameOf(ds, 'groupBuys', r.groupBuyId) ?? r.groupBuyId}, ${r.name}`;
  if (table === 'pricing' || table === 'testingRecords') {
    const ev = ds.events.find((e) => e.id === r.eventId);
    const where = ev ? `${nameOf(ds, 'groupBuys', ev.groupBuyId) ?? ''} ${ev.name}` : String(r.eventId);
    const what = r.peptideId ? `${nameOf(ds, 'peptides', r.peptideId) ?? r.peptideId}${r.strength ? ` ${r.strength} ${r.strengthUnit}` : ''}` : 'Product not specified';
    return table === 'pricing' ? `${what}${r.vendorId ? ` from ${nameOf(ds, 'vendors', r.vendorId) ?? r.vendorId}` : ''}, ${r.price} ${r.currency}, ${where}` : `${nameOf(ds, 'testingTypes', r.testingTypeId) ?? r.testingTypeId}, ${what}, ${where}`;
  }
  return String(r.name ?? r.id);
}

export function refOptions(ds: Dataset, table: TableName): Option[] {
  if (table === 'events') {
    const orgs = new Map(ds.groupBuys.map((g) => [g.id, g.name]));
    return [...ds.events]
      .sort((a, b) => (b.scheduledStart ?? b.actualStart ?? '').localeCompare(a.scheduledStart ?? a.actualStart ?? ''))
      .map((e) => [e.id, `${orgs.get(e.groupBuyId) ?? ''}, ${e.name}`]);
  }
  return (ds[table] as unknown as AnyRecord[])
    .map((r): Option => [r.id, String(r.name ?? r.id), [r.abbreviation, r.abbreviations, r.aliases, r.alternativeNames].flat().filter(Boolean).join(' ')])
    .sort((a, b) => a[1].localeCompare(b[1]));
}

/** Asks once more before an action that removes work. */
export function ConfirmButton({ label, confirm, onConfirm, small }: { label: string; confirm: string; onConfirm: () => void; small?: boolean }) {
  const [asking, setAsking] = useState(false);
  const cls = small ? 'btn small' : 'btn';
  if (!asking)
    return (
      <button type="button" class={cls} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  return (
    <span class="actions">
      <button
        type="button"
        class={`${cls} danger`}
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirm}
      </button>
      <button type="button" class={cls} onClick={() => setAsking(false)} autoFocus>
        Keep
      </button>
    </span>
  );
}
