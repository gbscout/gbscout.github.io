import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';

export interface Column<T> {
  key: string;
  label: string;
  /** Used for sorting. Return null for unknown; unknown rows always sort last. */
  sort?: (row: T) => string | number | null;
  cell: (row: T) => ComponentChildren;
  num?: boolean;
  title?: string;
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

export function DataTable<T>({ label, rows, columns, rowKey, initialSort, empty, pageSize = 50, selection }: Props<T>) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(pageSize);
  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort?.key);
    if (!col?.sort) return rows;
    const dir = sort!.desc ? -1 : 1;
    return rows
      .map((row) => ({ row, v: col.sort!(row) }))
      .sort((a, b) => {
        if (a.v === null || b.v === null) return a.v === b.v ? 0 : a.v === null ? 1 : -1;
        return dir * (typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : collator.compare(String(a.v), String(b.v)));
      })
      .map((x) => x.row);
  }, [rows, sort, columns]);
  const pages = Math.max(1, Math.ceil(sorted.length / size));
  useEffect(() => setPage(0), [rows.length, sort, size]);
  const at = Math.min(page, pages - 1);
  const shown = sorted.slice(at * size, (at + 1) * size);

  if (!rows.length) return <p class="empty">{empty ?? 'Nothing to show.'}</p>;
  const allKeys = selection ? rows.map(rowKey) : [];
  const allSelected = !!selection && allKeys.every((k) => selection.selected.has(k));
  return (
    <div class="table-block">
      <div class="table-scroll" tabIndex={0} role="region" aria-label={label}>
        <table>
          <thead>
            <tr>
              {selection && (
                <th class="check">
                  <input type="checkbox" aria-label={`Select all ${allKeys.length} rows`} checked={allSelected} onChange={() => selection.onChange(allSelected ? new Set() : new Set(allKeys))} />
                </th>
              )}
              {columns.map((c) => {
                const on = sort?.key === c.key;
                return (
                  <th key={c.key} class={c.num ? 'num' : ''} title={c.title} aria-sort={on ? (sort!.desc ? 'descending' : 'ascending') : undefined}>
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
          <tbody>
            {shown.map((row) => {
              const k = rowKey(row);
              return (
                <tr key={k}>
                  {selection && (
                    <td class="check">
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
                  {columns.map((c) => (
                    <td key={c.key} class={c.num ? 'num' : ''}>
                      {c.cell(row)}
                    </td>
                  ))}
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
