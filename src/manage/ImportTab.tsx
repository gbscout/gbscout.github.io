import { useMemo, useState } from 'preact/hooks';
import { today } from '../lib/calc.ts';
import { count } from '../lib/format.ts';
import { planImport, readImport, toEdits, type PlannedRow } from '../lib/importing.ts';
import { TABLES, TABLE_NAMES } from '../lib/model.ts';
import type { TableName } from '../lib/types.ts';
import { draftDataset, edit, useStore } from '../store.ts';
import { Panel, Segmented } from '../ui/base.tsx';
import { DataTable } from '../ui/table.tsx';
import { TablePicker, describe } from './shared.tsx';

export function ImportTab() {
  const s = useStore();
  const ds = draftDataset(s);
  const [table, setTable] = useState<TableName>('pricing');
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [skipErrors, setSkip] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const load = async (f: File | undefined) => {
    if (!f) return;
    setDone(null);
    // File names such as pricing.csv or testing-records.json say which table they hold.
    const match = TABLE_NAMES.find((t) => f.name.toLowerCase().startsWith(TABLES[t].file.replace('.json', '')));
    if (match) setTable(match);
    setFile({ name: f.name, text: await f.text() });
  };
  const result = useMemo(() => {
    if (!file) return null;
    const read = readImport(file.name, file.text, table, ds);
    if (read.errors.length) return { errors: read.errors, plan: null };
    return { errors: [], plan: planImport(ds, s.published, read.sources, { replace: mode === 'replace', skipErrors, today: today() }) };
  }, [file, table, mode, skipErrors, ds, s.published]);

  const plan = result?.plan;
  const n = (state: PlannedRow['state']) => plan!.rows.filter((r) => r.state === state && !r.errors.length).length;
  const bad = plan?.rows.filter((r) => r.errors.length) ?? [];
  const warned = plan?.rows.filter((r) => !r.errors.length && r.warnings.length) ?? [];
  const usable = plan ? n('new') + n('changed') + plan.removed.length : 0;
  const blocked = !plan || plan.errors.length > 0 || (bad.length > 0 && !skipErrors) || usable === 0;
  return (
    <>
      <Panel title="Choose a file" note="CSV or JSON. Nothing is saved until you confirm the preview.">
        <div class="filter-row">
          <TablePicker value={table} onChange={setTable} label="Import into" />
          <label class="field">
            <span class="label">File</span>
            <input
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={(e) => {
                void load(e.currentTarget.files?.[0]);
                e.currentTarget.value = '';
              }}
            />
          </label>
          <a class="btn" href={`./templates/${TABLES[table].file.replace('.json', '.csv')}`} download>
            Download CSV template
          </a>
        </div>
        <ul class="notes">
          <li>Leave a cell blank when the value is unknown. Do not type 0.</li>
          <li>Columns that point to another record accept its ID, name or abbreviation. For events, use the organization and event name together, such as "TNH Round 1".</li>
          <li>Separate several values in one cell with |. Type "none" when testing or laboratories are documented as none.</li>
          <li>Write dates as 2026-01-31. Dates saved by Excel as 1/31/2026 also work, always read month first.</li>
          <li>Rows with an existing ID update that record. Rows with a blank ID are added.</li>
        </ul>
      </Panel>
      {done && (
        <div class="callout ok" role="status">
          <p>
            {done} <a href="#/manage/publish">Review and publish</a>
          </p>
        </div>
      )}
      {file && result && (
        <Panel
          title={`Preview of ${file.name}`}
          actions={
            <Segmented
              label="Import mode"
              value={mode}
              options={[
                ['merge', 'Add and update'],
                ['replace', 'Replace whole table'],
              ]}
              onChange={setMode}
            />
          }
        >
          {(result.errors.length > 0 || (plan && plan.errors.length > 0)) && (
            <div class="callout error" role="alert">
              <strong>This file cannot be imported</strong>
              {[...result.errors, ...(plan?.errors ?? [])].slice(0, 20).map((e) => (
                <span key={e}>{e}</span>
              ))}
            </div>
          )}
          {plan && (
            <>
              <p>
                {count(n('new'), 'new record')}, {n('changed')} updated, {n('unchanged')} unchanged, {plan.removed.length} removed, {count(bad.length, 'row')} with errors.
              </p>
              {mode === 'replace' && plan.removed.length > 0 && (
                <p class="callout">
                  <span>Replacing removes {count(plan.removed.length, 'record')} that the file does not contain{plan.removed.some((r) => r.table === 'pricing') ? ', including historical prices' : ''}.</span>
                </p>
              )}
              {bad.length > 0 && (
                <>
                  <ul class="issues">
                    {bad.slice(0, 200).map((r, i) => (
                      <li key={i}>
                        <strong>{r.where}</strong>
                        <span class="problem">{[...new Set(r.errors)].join(' ')}</span>
                      </li>
                    ))}
                  </ul>
                  <label class="check-field">
                    <input type="checkbox" checked={skipErrors} onChange={() => setSkip(!skipErrors)} /> Leave out the {count(bad.length, 'row')} with errors and import the rest
                  </label>
                </>
              )}
              {warned.length > 0 && (
                <details>
                  <summary>{count(warned.length, 'row')} to check</summary>
                  <ul class="issues">
                    {warned.slice(0, 200).map((r, i) => (
                      <li key={i}>
                        <strong>{r.where}</strong>
                        <span class="problem warning">{r.warnings.join(' ')}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <DataTable
                label="Import preview"
                rows={plan.rows}
                rowKey={(r) => `${r.table}|${r.where}`}
                pageSize={25}
                empty="The file has no rows. The example row in a template is always skipped."
                columns={[
                  { key: 'where', label: 'Row', sort: (r) => r.where, cell: (r) => r.where },
                  { key: 'state', label: 'Result', sort: (r) => (r.errors.length ? 'error' : r.state), cell: (r) => (r.errors.length ? <span class="problem">Error</span> : { new: 'New', changed: 'Updated', unchanged: 'Unchanged' }[r.state]) },
                  { key: 'what', label: 'Record', cell: (r) => describe(ds, r.table, r.record) },
                  { key: 'table', label: 'Table', sort: (r) => r.table, cell: (r) => TABLES[r.table].label },
                  { key: 'id', wide: true, label: 'ID', sort: (r) => r.record.id, cell: (r) => <code>{r.record.id}</code> },
                ]}
              />
              <div class="actions">
                <button
                  type="button"
                  class="btn primary"
                  disabled={blocked}
                  onClick={() => {
                    edit(toEdits(plan));
                    setDone(`Imported ${count(usable, 'change')} from ${file.name} into your draft.`);
                    setFile(null);
                  }}
                >
                  Import {count(usable, 'change')} into draft
                </button>
                <button type="button" class="btn" onClick={() => setFile(null)}>
                  Cancel
                </button>
              </div>
            </>
          )}
        </Panel>
      )}
    </>
  );
}
