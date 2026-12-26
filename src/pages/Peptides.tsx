import { useMemo, useState } from 'preact/hooks';
import { stats } from '../lib/calc.ts';
import { recordCoverage } from '../lib/db.ts';
import { filterPrices } from '../lib/filters.ts';
import { count, perMg } from '../lib/format.ts';
import { nameKey } from '../lib/text.ts';
import type { Peptide } from '../lib/types.ts';
import { useDb } from '../store.ts';
import { DateText, Facts, PageHead, Panel, Unknown, orgShort } from '../ui/base.tsx';
import { FilterBar, useFilters } from '../ui/filters.tsx';
import { PriceExplorer, PriceTable } from '../ui/prices.tsx';
import { DataTable, type Column } from '../ui/table.tsx';
import { TestingCaution, TestingTable } from '../ui/testing.tsx';

export function PeptidesPage() {
  const db = useDb();
  const [q, setQ] = useState('');
  const info = useMemo(
    () =>
      new Map(
        db.ds.peptides.map((p) => {
          const rows = (db.pricesByPeptide.get(p.id) ?? []).filter((r) => !r.corrected);
          return [
            p.id,
            {
              events: new Set(rows.map((r) => r.event)).size,
              prices: rows.length,
              usd: stats(rows.filter((r) => r.rec.currency === 'USD' && r.rec.pricingBasis !== 'per_gram').map((r) => r.m.perMg)),
              last: rows.reduce<string | null>((a, r) => (a && a > r.rec.recordedDate ? a : r.rec.recordedDate), null),
              reports: (db.testsByPeptide.get(p.id) ?? []).filter((t) => recordCoverage(t) === 'documented').length,
            },
          ];
        }),
      ),
    [db],
  );
  const columns = useMemo<Column<Peptide>[]>(
    () => [
      { key: 'name', label: 'Peptide', sort: (p) => p.name, cell: (p) => <a href={`#/peptides/${p.id}`}>{p.name}</a> },
      { key: 'abbr', wide: true, label: 'Also known as', cell: (p) => [...p.abbreviations, ...p.alternativeNames].join(', ') || <span class="muted">–</span> },
      { key: 'events', label: 'Events', num: true, sort: (p) => info.get(p.id)!.events, cell: (p) => info.get(p.id)!.events },
      { key: 'prices', label: 'Prices', num: true, sort: (p) => info.get(p.id)!.prices, cell: (p) => info.get(p.id)!.prices },
      ...(
        [
          ['min', 'Lowest per mg'],
          ['median', 'Median per mg'],
          ['max', 'Highest per mg'],
        ] as const
      ).map(([k, label]): Column<Peptide> => ({
        key: k,
        label,
        detail: k === 'max',
        num: true,
        title: 'US dollar prices for filled vials only. Raw powder sold by the gram is left out.',
        sort: (p) => info.get(p.id)!.usd[k],
        cell: (p) => {
          const v = info.get(p.id)!.usd[k];
          return v === null ? <Unknown title={p.measurementUnit === 'IU' ? 'IU is not converted to milligrams.' : 'No US dollar price per mg recorded for filled vials.'}>Not available</Unknown> : perMg(v);
        },
      })),
      { key: 'reports', label: 'Linked reports', num: true, sort: (p) => info.get(p.id)!.reports, cell: (p) => info.get(p.id)!.reports },
      { key: 'last', detail: true, label: 'Last price', sort: (p) => info.get(p.id)!.last, cell: (p) => <DateText value={info.get(p.id)!.last} /> },
    ],
    [info],
  );
  const assumed = db.prices.filter((p) => !p.corrected && p.rec.kitSizeSource === 'assumed' && p.rec.pricingBasis === 'per_kit' && p.rec.currency === 'USD' && p.m.perMg !== null).length;
  const rows = useMemo(() => db.ds.peptides.filter((p) => !q || [p.name, ...p.abbreviations, ...p.alternativeNames].some((n) => nameKey(n).includes(nameKey(q)))), [db, q]);
  return (
    <>
      <PageHead title="Peptides">Standardized names with their recorded prices. Per-milligram figures use US dollar prices for filled vials, not raw powder.</PageHead>
      <div class="filters">
        <div class="filter-row">
          <label class="field">
            <span class="label">Name or abbreviation</span>
            <input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
          </label>
        </div>
      </div>
      {assumed > 0 && <p class="note">{count(assumed, 'price')} behind these figures {assumed === 1 ? 'assumes' : 'assume'} the usual kit size, because the source does not print it.</p>}
      <DataTable label="Peptides" rows={rows} columns={columns} rowKey={(p) => p.id} initialSort={{ key: 'name' }} empty="No peptides match." />
    </>
  );
}

export function PeptidePage({ id, params }: { id: string; params: URLSearchParams }) {
  const db = useDb();
  const f = useFilters(params);
  const peptide = db.peptides.get(id);
  const all = db.pricesByPeptide.get(id) ?? [];
  const rows = useMemo(() => filterPrices(all, { ...f, peptide: [] }), [all, f]);
  const byOrg = useMemo(() => {
    const m = new Map<string, { key: string; org: string; id: string; currency: string; raw: boolean; rows: typeof rows }>();
    for (const r of rows) {
      if (r.corrected) continue;
      const raw = r.rec.pricingBasis === 'per_gram';
      const key = `${r.event.org.id}|${r.rec.currency}|${raw}`;
      if (!m.has(key)) m.set(key, { key, org: r.event.org.name, id: r.event.org.id, currency: r.rec.currency, raw, rows: [] });
      m.get(key)!.rows.push(r);
    }
    return [...m.values()].map((g) => ({ ...g, s: stats(g.rows.map((r) => r.m.perMg)) }));
  }, [rows]);
  if (!peptide) return <PageHead title="Peptide not found" back={['#/peptides', 'All peptides']} />;
  const tests = db.testsByPeptide.get(id) ?? [];
  const strengths = [...new Map(all.map((r) => [`${r.rec.strength} ${r.rec.strengthUnit}`, r.rec.strength]))].sort((a, b) => a[1] - b[1]).map(([s]) => s);
  // Limit choices to what exists for this peptide.
  const scoped = { ...db, prices: all };
  return (
    <>
      <PageHead title={peptide.name} back={['#/peptides', 'All peptides']}>
        {[...peptide.abbreviations, ...peptide.alternativeNames].join(', ') || 'No other names recorded.'}
      </PageHead>
      <Panel>
        <Facts
          items={[
            ['Recorded strengths', strengths.join(', ') || <Unknown>None</Unknown>],
            ['Measured in', peptide.measurementUnit],
            ['Events', new Set(all.map((r) => r.event)).size],
            ['Organizations', [...new Set(all.map((r) => orgShort(r.event.org)))].join(', ') || <Unknown>None</Unknown>],
            ['Linked test reports', tests.filter((t) => recordCoverage(t) === 'documented').length],
          ]}
        />
        {peptide.notes && <p class="note">{peptide.notes}</p>}
      </Panel>
      <FilterBar db={scoped} f={{ ...f, peptide: [] }} main={['from', 'strength', 'org', 'vendor', 'lab', 'type']} more={['guarantee', 'price', 'ppm', 'currency', 'testStatus']} dateLabel="Price recorded" />
      <PriceExplorer rows={rows} params={params} />
      <Panel title="Price per mg by organization">
        <DataTable
          label="Price per mg by organization"
          rows={byOrg}
          rowKey={(g) => g.key}
          initialSort={{ key: 'org' }}
          empty="No prices match."
          columns={[
            { key: 'org', label: 'Organization', sort: (g) => g.org, cell: (g) => <a href={`#/group-buys/${g.id}?peptide=${id}`}>{g.org}</a> },
            { key: 'form', label: 'Form', sort: (g) => (g.raw ? 'Raw powder' : 'Vials'), cell: (g) => (g.raw ? 'Raw powder' : 'Vials') },
            { key: 'currency', label: 'Currency', sort: (g) => g.currency, cell: (g) => g.currency },
            { key: 'n', label: 'Prices', num: true, sort: (g) => g.rows.length, cell: (g) => g.rows.length },
            ...(['mean', 'median', 'min', 'max'] as const).map((k) => ({
              key: k,
              label: { mean: 'Average', median: 'Median', min: 'Lowest', max: 'Highest' }[k],
              num: true,
              sort: (g: (typeof byOrg)[0]) => g.s[k],
              cell: (g: (typeof byOrg)[0]) => (g.s[k] === null ? <Unknown>Not available</Unknown> : perMg(g.s[k]!, g.currency)),
            })),
          ]}
        />
      </Panel>
      <Panel title="Recorded prices" note={count(rows.length, 'record')}>
        <PriceTable rows={rows} label="Recorded prices" hide={['peptide']} />
      </Panel>
      <Panel title="Testing records for this peptide">
        <TestingCaution />
        <TestingTable db={db} rows={tests} label="Testing records for this peptide" />
      </Panel>
    </>
  );
}
