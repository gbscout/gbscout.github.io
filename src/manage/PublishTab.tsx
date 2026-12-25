import { useMemo } from 'preact/hooks';
import { countChanges, findConflicts } from '../lib/changes.ts';
import { count } from '../lib/format.ts';
import { TABLES, TABLE_NAMES, serializeTable } from '../lib/model.ts';
import type { AnyRecord, TableName } from '../lib/types.ts';
import { validateDataset } from '../lib/validate.ts';
import { discardDraft, draftDataset, edit, useStore } from '../store.ts';
import { Panel, download } from '../ui/base.tsx';
import { DataTable } from '../ui/table.tsx';
import { ConfirmButton, describe } from './shared.tsx';

export function PublishTab() {
  const s = useStore();
  const ds = draftDataset(s);
  const issues = useMemo(() => validateDataset(ds), [ds]);
  const errors = issues.filter((i) => i.level === 'error');
  const conflicts = useMemo(() => findConflicts(s.published, s.changes), [s.published, s.changes]);
  const touched = TABLE_NAMES.filter((t) => s.changes[t]);
  const rows = useMemo(
    () =>
      touched.flatMap((table) => {
        const c = s.changes[table]!;
        const pub = new Map((s.published[table] as unknown as AnyRecord[]).map((r) => [r.id, r]));
        return [
          ...Object.values(c.upserts).map((r) => ({ table, id: r.id, what: pub.has(r.id) ? 'Edited' : 'New', label: describe(ds, table, r) })),
          ...c.deletes.map((id) => ({ table, id, what: 'Deleted', label: pub.has(id) ? describe(s.published, table, pub.get(id)!) : id })),
        ];
      }),
    [s.changes, s.published, ds],
  );
  const undo = (table: TableName, id: string) => {
    const was = (s.published[table] as unknown as AnyRecord[]).find((r) => r.id === id);
    edit([was ? { table, upserts: [was] } : { table, deletes: [id] }]);
  };
  const repo = s.site.repositoryUrl;
  const n = countChanges(s.changes);
  return (
    <>
      {n === 0 ? (
        <Panel title="No changes to publish">
          <p>Your draft matches the published site. Changes you make under Records, Enter prices in bulk, or Import appear here.</p>
        </Panel>
      ) : (
        <>
          {conflicts.length > 0 && (
            <div class="callout error" role="alert">
              <strong>{count(conflicts.length, 'record')} changed on the site after you edited {conflicts.length === 1 ? 'it' : 'them'}</strong>
              <span>Publishing your draft would overwrite the newer version. Undo your edit, then make it again: {conflicts.slice(0, 5).map((c) => c.id).join(', ')}.</span>
            </div>
          )}
          {errors.length > 0 && (
            <div class="callout error" role="alert">
              <strong>{count(errors.length, 'problem')} to fix before publishing</strong>
              {errors.slice(0, 20).map((i) => (
                <span key={i.id + i.message}>
                  <a href={`#/manage/records?table=${i.table}&edit=${encodeURIComponent(i.id)}`}>{i.id}</a>: {i.message}
                </span>
              ))}
            </div>
          )}
          <Panel title={count(n, 'change')} actions={<ConfirmButton label="Discard draft" confirm={`Discard all ${n}`} onConfirm={discardDraft} />}>
            <DataTable
              label="Changes in your draft"
              rows={rows}
              rowKey={(r) => `${r.table}|${r.id}`}
              pageSize={25}
              columns={[
                { key: 'what', label: 'Change', sort: (r) => r.what, cell: (r) => r.what },
                { key: 'label', label: 'Record', sort: (r) => r.label, cell: (r) => r.label },
                { key: 'table', label: 'Table', sort: (r) => r.table, cell: (r) => TABLES[r.table].label },
                {
                  key: 'undo',
                  label: '',
                  cell: (r) => (
                    <button type="button" class="btn small" onClick={() => undo(r.table, r.id)} aria-label={`Undo ${r.id}`}>
                      Undo
                    </button>
                  ),
                },
              ]}
            />
          </Panel>
          <Panel title="Publish">
            <ol class="steps-list">
              <li>
                <p>Download each changed file. Keep the file names as they are.</p>
                <div class="actions">
                  {touched.map((t) => (
                    <button key={t} type="button" class="btn primary" disabled={errors.length > 0} onClick={() => download(TABLES[t].file, serializeTable(t, ds[t]), 'application/json')}>
                      {TABLES[t].file}
                    </button>
                  ))}
                </div>
              </li>
              <li>
                {repo ? (
                  <a href={`${repo}/upload/${s.site.branch}/data`} target="_blank" rel="noopener noreferrer">
                    Open the data folder upload page on GitHub
                  </a>
                ) : (
                  'Open the data folder of the repository on GitHub, then choose Add file and Upload files'
                )}
                , and drag the files in. If the page says you cannot upload, sign in with an account that can edit the repository.
              </li>
              <li>Describe the change and choose Commit changes. GitHub checks the data and updates the site in a few minutes. If a check fails, the current site stays up.</li>
              <li>Reload this page. Changes that are live disappear from your draft.</li>
            </ol>
          </Panel>
        </>
      )}
    </>
  );
}
