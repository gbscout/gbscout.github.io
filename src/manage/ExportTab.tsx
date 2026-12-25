import { countChanges } from '../lib/changes.ts';
import { tableToCsv } from '../lib/csv.ts';
import { TABLES, TABLE_NAMES, serializeTable } from '../lib/model.ts';
import { draftDataset, useStore } from '../store.ts';
import { Panel, download } from '../ui/base.tsx';

export function ExportTab() {
  const s = useStore();
  const ds = draftDataset(s);
  return (
    <Panel
      title="Export"
      note={countChanges(s.changes) ? 'Exports include the changes in your draft.' : 'Exports contain the published data.'}
      actions={
        <button type="button" class="btn" onClick={() => download('gbscout-all-data.json', JSON.stringify(ds, null, 2), 'application/json')}>
          Download everything as JSON
        </button>
      }
    >
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Table</th>
              <th class="num">Records</th>
              <th>Download</th>
            </tr>
          </thead>
          <tbody>
            {TABLE_NAMES.map((t) => {
              const base = TABLES[t].file.replace('.json', '');
              return (
                <tr key={t}>
                  <td>{TABLES[t].label}</td>
                  <td class="num">{ds[t].length.toLocaleString('en-US')}</td>
                  <td>
                    <span class="actions">
                      <button type="button" class="btn small" onClick={() => download(`${base}.csv`, tableToCsv(t, ds[t], ds), 'text/csv')}>
                        CSV
                      </button>
                      <button type="button" class="btn small" onClick={() => download(TABLES[t].file, serializeTable(t, ds[t]), 'application/json')}>
                        JSON
                      </button>
                      <a class="btn small" href={`./templates/${base}.csv`} download>
                        Blank CSV template
                      </a>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="note">Pricing CSVs also contain calculated columns. They are checked against the row when you import the file again, and are never stored.</p>
    </Panel>
  );
}
