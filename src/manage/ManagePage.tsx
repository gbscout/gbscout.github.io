import { countChanges } from '../lib/changes.ts';
import { setPreview, useStore } from '../store.ts';
import { PageHead } from '../ui/base.tsx';
import { BulkPrices } from './BulkPrices.tsx';
import { ExportTab } from './ExportTab.tsx';
import { ImportTab } from './ImportTab.tsx';
import { PublishTab } from './PublishTab.tsx';
import { RecordsTab } from './RecordsTab.tsx';

const TABS: [string, string][] = [
  ['records', 'Records'],
  ['prices', 'Enter prices in bulk'],
  ['import', 'Import'],
  ['export', 'Export'],
  ['publish', 'Review and publish'],
];

export function ManagePage({ tab, params }: { tab: string; params: URLSearchParams }) {
  const s = useStore();
  const n = countChanges(s.changes);
  return (
    <>
      <PageHead
        title="Data management"
        actions={
          n > 0 && (
            <label class="check-field">
              <input type="checkbox" checked={s.preview} onChange={() => setPreview(!s.preview)} /> Preview my draft across the site
            </label>
          )
        }
      >
        Changes are saved as a draft in this browser only. Visitors see them after you commit the files to GitHub.
      </PageHead>
      {!s.draftStored && (
        <div class="callout error" role="alert">
          <p>This browser would not save the draft, so it will be lost when you close the page. Download your files from Review and publish before leaving.</p>
        </div>
      )}
      <nav class="tabs" aria-label="Data management">
        {TABS.map(([id, label]) => (
          <a key={id} href={`#/manage/${id}`} aria-current={tab === id ? 'page' : undefined}>
            {label}
            {id === 'publish' && n > 0 && ` (${n})`}
          </a>
        ))}
      </nav>
      {tab === 'prices' ? <BulkPrices /> : tab === 'import' ? <ImportTab /> : tab === 'export' ? <ExportTab /> : tab === 'publish' ? <PublishTab /> : <RecordsTab params={params} />}
    </>
  );
}
