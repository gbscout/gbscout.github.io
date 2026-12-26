import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Segmented } from './base.tsx';

export interface Column<T> {
  key: string;
  label: string;
  /** Used for sorting. Return null for unknown; unknown rows always sort last. */
  sort?: (row: T) => string | number | null;
  cell: (row: T) => ComponentChildren;
  num?: boolean;
  title?: string;
  /** Shown only in the detailed view. */
  detail?: boolean;
  /** Takes a full line on a phone card. */
  wide?: boolean;
}

/** One choice for every table, remembered in this browser. */
const DETAIL_KEY = 'gbscout-columns';
const detailChanged = new EventTarget();
let detailed = false;
try {
  detailed = localStorage.getItem(DETAIL_KEY) === 'detailed';
} catch {}
export function useDetailed() {
  const [value, set] = useState(detailed);
  useEffect(() => {
    const on = () => set(detailed);
    on();
    detailChanged.addEventListener('change', on);
    return () => detailChanged.removeEventListener('change', on);
  }, []);
  const change = (next: boolean) => {
    detailed = next;
    try {
      localStorage.setItem(DETAIL_KEY, next ? 'detailed' : 'summary');
    } catch {}
    detailChanged.dispatchEvent(new Event('change'));
  };
  return [value, change] as const;
}

interface Props<T> {
  label: string;
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  initialSort?: { key: string; desc?: boolean };
  empty?: ComponentChildren;
  pageSize?: number;
  /** Adds a checkbox column. */
  selection?: { selected: Set<string>; onChange: (next: Set<string>) => void };
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

const cls = (c: Pick<Column<never>, 'num' | 'wide'>, i: number) => [i === 0 && 'lead', c.num && 'num', c.wide && 'wide'].filter(Boolean).join(' ');

export function DataTable<T>({ label, rows, columns: every, rowKey, initialSort, empty, pageSize = 50, selection }: Props<T>) {
  const [all, setAll] = useDetailed();
  const hasDetail = every.some((c) => c.detail);
  const columns = useMemo(() => (all ? every : every.filter((c) => !c.detail)), [every, all]);
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(pageSize);
  const sorted = useMemo(() => {
    const col = every.find((c) => c.key === sort?.key);
    if (!col?.sort) return rows;
    const dir = sort!.desc ? -1 : 1;
    return rows
      .map((row) => ({ row, v: col.sort!(row) }))
      .sort((a, b) => {
        if (a.v === null || b.v === null) return a.v === b.v ? 0 : a.v === null ? 1 : -1;
        return dir * (typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : collator.compare(String(a.v), String(b.v)));
      })
      .map((x) => x.row);
  }, [rows, sort, every]);
  const pages = Math.max(1, Math.ceil(sorted.length / size));
  useEffect(() => setPage(0), [rows.length, sort, size]);
  const at = Math.min(page, pages - 1);
  const shown = sorted.slice(at * size, (at + 1) * size);

  if (!rows.length) return <p class="empty">{empty ?? 'Nothing to show.'}</p>;
  const allKeys = selection ? rows.map(rowKey) : [];
  const allSelected = !!selection && allKeys.every((k) => selection.selected.has(k));
  const toggleAll = () => selection!.onChange(allSelected ? new Set() : new Set(allKeys));
  const sortable = columns.filter((c) => c.sort);
  return (
    <div class="table-block">
      <div class={hasDetail ? 'table-tools' : 'table-tools cards-only'}>
        {/* Cards have no header row, so phones sort and select from here. */}
        {sortable.length > 0 && rows.length > 1 && (
          <div class="card-sort">
            <select aria-label={`Sort ${label}`} value={sortable.some((c) => c.key === sort?.key) ? sort!.key : ''} onChange={(e) => setSort({ key: e.currentTarget.value, desc: sort?.desc })}>
              <option value="" disabled>
                Sort by
              </option>
              {sortable.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <button type="button" class="btn" disabled={!sort} aria-label={sort?.desc ? 'Descending. Sort ascending' : 'Ascending. Sort descending'} onClick={() => sort && setSort({ ...sort, desc: !sort.desc })}>
              {sort?.desc ? '▼' : '▲'}
            </button>
          </div>
        )}
        {selection && (
          <label class="check-field card-select">
            <input type="checkbox" checked={allSelected} onChange={toggleAll} /> Select all {allKeys.length}
          </label>
        )}
        {hasDetail && <Segmented label="Columns" value={all ? 'detailed' : 'summary'} options={[['summary', 'Summary'], ['detailed', 'Detailed']]} onChange={(v) => setAll(v === 'detailed')} />}
      </div>
      <div class="table-scroll" tabIndex={0} role="region" aria-label={label}>
        <table class="data" role="table">
          <thead role="rowgroup">
            <tr role="row">
              {selection && (
                <th class="check" role="columnheader">
                  <input type="checkbox" aria-label={`Select all ${allKeys.length} rows`} checked={allSelected} onChange={toggleAll} />
                </th>
              )}
              {columns.map((c, i) => {
                const on = sort?.key === c.key;
                return (
                  <th key={c.key} role="columnheader" class={cls(c, i)} title={c.title} aria-sort={on ? (sort!.desc ? 'descending' : 'ascending') : undefined}>
                    {c.sort ? (
                      <button type="button" onClick={() => setSort({ key: c.key, desc: on ? !sort!.desc : false })}>
                        {c.label}
                        <span class="sort" aria-hidden="true">
                          {on ? (sort!.desc ? '▼' : '▲') : ''}
                        </span>
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {shown.map((row) => {
              const k = rowKey(row);
              return (
                <tr key={k} role="row">
                  {selection && (
                    <td class="check" role="cell">
                      <input
                        type="checkbox"
                        aria-label={`Select ${k}`}
                        checked={selection.selected.has(k)}
                        onChange={() => {
                          const next = new Set(selection.selected);
                          if (!next.delete(k)) next.add(k);
                          selection.onChange(next);
                        }}
                      />
                    </td>
                  )}
                  {columns.map((c, i) => {
                    const value = c.cell(row);
                    const blank = value === null || value === undefined || value === '' || value === false;
                    return (
                      <td key={c.key} role="cell" class={`${cls(c, i)}${blank ? ' blank' : ''}`} data-label={c.label}>
                        {value}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sorted.length > 25 && (
        <div class="pager">
          <span>
            {(at * size + 1).toLocaleString('en-US')} to {Math.min(sorted.length, (at + 1) * size).toLocaleString('en-US')} of {sorted.length.toLocaleString('en-US')}
          </span>
          <label>
            Rows per page{' '}
            <select value={size} onChange={(e) => setSize(+e.currentTarget.value)}>
              {[25, 50, 100, 250].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button type="button" class="btn small" disabled={at === 0} onClick={() => setPage(at - 1)}>
            Previous
          </button>
          <button type="button" class="btn small" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}
