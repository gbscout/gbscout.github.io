import { useMemo } from 'preact/hooks';
import { filterPrices, parseFilters } from '../lib/filters.ts';
import { count } from '../lib/format.ts';
import { search, type SearchHit } from '../lib/search.ts';
import { searchIndexOf, useDb } from '../store.ts';
import { Empty, PageHead, Panel } from '../ui/base.tsx';
import { PriceTable } from '../ui/prices.tsx';

const GROUPS: [SearchHit['kind'], string][] = [
  ['Peptide', 'Peptides'],
  ['Group buy', 'Group buys'],
  ['Event', 'Events'],
  ['Vendor', 'Vendors'],
  ['Laboratory', 'Laboratories'],
  ['Testing category', 'Testing categories'],
];

export function SearchPage({ q }: { q: string }) {
  const db = useDb();
  const hits = useMemo(() => search(searchIndexOf(db), q), [db, q]);
  const peptides = hits.filter((h) => h.kind === 'Peptide').map((h) => h.id);
  // Matching a peptide by any of its names also brings up its prices and events.
  const prices = useMemo(() => {
    if (!peptides.length) return [];
    const f = parseFilters(new URLSearchParams(peptides.map((p) => ['peptide', p])));
    return filterPrices(db.prices, f);
  }, [db, peptides.join()]);
  return (
    <>
      <PageHead title={q ? `Results for "${q}"` : 'Search'}>{q ? count(hits.length, 'match', 'matches') : 'Type in the search box above.'}</PageHead>
      {q && !hits.length && <Empty>Nothing matches. Try a shorter name or an abbreviation.</Empty>}
      {GROUPS.map(([kind, label]) => {
        const list = hits.filter((h) => h.kind === kind);
        return list.length ? (
          <Panel key={kind} title={label}>
            <ul class="rows">
              {list.slice(0, 50).map((h) => (
                <li key={h.id}>
                  <a href={h.href}>{h.label}</a>
                  <span class="muted">{h.detail}</span>
                </li>
              ))}
            </ul>
            {list.length > 50 && <p class="note">Showing 50 of {list.length}.</p>}
          </Panel>
        ) : null;
      })}
      {prices.length > 0 && (
        <Panel title="Recorded prices" actions={<a href={`#/prices?${peptides.map((p) => `peptide=${p}`).join('&')}`}>Open in price history</a>}>
          <PriceTable rows={prices} label="Recorded prices" />
        </Panel>
      )}
    </>
  );
}
