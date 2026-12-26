import { useMemo } from 'preact/hooks';
import { filterPrices } from '../lib/filters.ts';
import { count } from '../lib/format.ts';
import { tableToCsv } from '../lib/csv.ts';
import { useDb } from '../store.ts';
import { PageHead, Panel, download } from '../ui/base.tsx';
import { FilterBar, useFilters } from '../ui/filters.tsx';
import { PriceExplorer, PriceTable } from '../ui/prices.tsx';

export function PricesPage({ params }: { params: URLSearchParams }) {
  const db = useDb();
  const f = useFilters(params);
  const rows = useMemo(() => filterPrices(db.prices, f), [db, f]);
  return (
    <>
      <PageHead
        title="Price history"
        actions={
          <button type="button" class="btn" disabled={!rows.length} onClick={() => download('gbscout-prices.csv', tableToCsv('pricing', rows.map((r) => r.rec), db.ds), 'text/csv')}>
            Download CSV
          </button>
        }
      >
        Every price observation, including earlier prices that later changed.
      </PageHead>
      <FilterBar
        db={db}
        f={f}
        dateLabel="Price recorded"
        main={['q', 'peptide', 'strength', 'org', 'vendor', 'from', 'lab']}
        more={['guarantee', 'event', 'price', 'ppm', 'currency', 'type', 'testStatus', 'status', 'shipping', 'admin', 'testing']}
      />
      <p class="result-count" role="status">
        {count(rows.length, 'pricing record')}
      </p>
      <PriceExplorer rows={rows} params={params} title="Prices over time" />
      <Panel title="Records">
        <PriceTable rows={rows} label="Pricing records" />
      </Panel>
    </>
  );
}
