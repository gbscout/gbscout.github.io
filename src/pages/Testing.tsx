import { useMemo } from 'preact/hooks';
import { eventCoverage, eventLabs, eventTypes, recordCoverage } from '../lib/db.ts';
import { filterEvents } from '../lib/filters.ts';
import { count } from '../lib/format.ts';
import type { Laboratory } from '../lib/types.ts';
import { setParams } from '../router.ts';
import { useDb } from '../store.ts';
import { Empty, ExternalLink, PageHead, Panel, Segmented, Unknown } from '../ui/base.tsx';
import { Columns, Legend, periodKey, periodsBetween } from '../ui/charts.tsx';
import { FilterBar, useFilters } from '../ui/filters.tsx';
import { DataTable } from '../ui/table.tsx';
import { CoverageMatrix, TestingCaution, TestingTable } from '../ui/testing.tsx';

const VIEWS = [
  ['matrix', 'Coverage'],
  ['records', 'Records and reports'],
  ['trends', 'Over time'],
  ['orgs', 'By organization'],
  ['peptides', 'By peptide'],
  ['labs', 'Laboratories'],
] as const;
type View = (typeof VIEWS)[number][0];

export function TestingPage({ params }: { params: URLSearchParams }) {
  const db = useDb();
  const f = useFilters(params);
  const view = (VIEWS.find(([v]) => v === params.get('view'))?.[0] ?? 'matrix') as View;
  // The peptide filter here is about what was tested, not what was priced.
  const base = useMemo(() => {
    const rows = filterEvents(db.events.values(), { ...f, peptide: [] });
    return f.peptide.length ? rows.filter((e) => e.tests.some((t) => t.peptideId && f.peptide.includes(t.peptideId))) : rows;
  }, [db, f]);
  const records = useMemo(
    () =>
      base
        .flatMap((e) => e.tests)
        .filter(
          (t) =>
            (!f.type.length || f.type.includes(t.testingTypeId)) &&
            (!f.testStatus.length || f.testStatus.includes(t.status)) &&
            (!f.lab.length || (t.laboratoryId !== null && f.lab.includes(t.laboratoryId))) &&
            (!f.peptide.length || (t.peptideId !== null && f.peptide.includes(t.peptideId))),
        ),
    [base, f],
  );
  const documented = records.filter((t) => recordCoverage(t) === 'documented').length;
  return (
    <>
      <PageHead title="Testing">What was announced, what was submitted, and what has a published report.</PageHead>
      <Segmented label="View" value={view} options={VIEWS.map(([v, l]) => [v, l])} onChange={(v) => setParams({ view: v === 'matrix' ? null : v })} />
      <FilterBar db={db} f={f} main={['org', 'lab', 'type', 'testStatus', 'peptide']} more={['event', 'status', 'from']} dateLabel="Event start" />
      <p class="result-count" role="status">
        {count(base.length, 'event')}, {count(records.length, 'testing record')}, {documented} with a report link
      </p>
      <TestingCaution />
      {view === 'matrix' && <CoverageMatrix db={db} events={base} />}
      {view === 'records' && <TestingTable db={db} rows={records} label="Testing records" />}
      {view === 'trends' && <Trends events={base} types={f.type} />}
      {view === 'orgs' && <ByOrg events={base} />}
      {view === 'peptides' && <ByPeptide records={records} />}
      {view === 'labs' && <Labs events={base} records={records} selected={f.lab} />}
    </>
  );
}

type Events = ReturnType<typeof filterEvents>;
type Records = Events[0]['tests'];

function Trends({ events, types }: { events: Events; types: string[] }) {
  const db = useDb();
  const data = useMemo(() => {
    const periods = periodsBetween(events.map((e) => e.start), 'quarter');
    const at = new Map(periods.map((p, i) => [p.key, i]));
    const charts = db.ds.testingTypes
      .filter((t) => !types.length || types.includes(t.id))
      .map((t) => {
        const values = periods.map(() => [0, 0]);
        for (const e of events) {
          if (!e.start) continue;
          const s = eventCoverage(e, t.id).state;
          const v = values[at.get(periodKey(e.start, 'quarter'))!];
          if (s === 'documented') v[0]++;
          else if (['reported', 'submitted', 'announced'].includes(s)) v[1]++;
        }
        return { t, values };
      });
    const max = Math.max(1, ...charts.flatMap((c) => c.values.map(([a, b]) => a + b)));
    return { periods: periods.map((p) => p.label), charts, max };
  }, [db, events, types]);
  const stacks = [
    { name: 'Documented', color: 'var(--cov-documented)' },
    { name: 'Announced or in progress only', color: 'var(--cov-announced)' },
  ];
  if (!data.periods.length) return <Empty>No dated events match.</Empty>;
  return (
    <Panel title="Events with each type of testing" note="Events by the quarter they started. All charts share one scale.">
      <Legend items={stacks} />
      <div class="multiples">
        {data.charts.map(({ t, values }) => (
          <div key={t.id}>
            <h3>{t.name}</h3>
            <Columns label={`${t.name} by quarter`} periods={data.periods} stacks={stacks} values={values} max={data.max} height={160} />
          </div>
        ))}
      </div>
    </Panel>
  );
}

function ByOrg({ events }: { events: Events }) {
  const db = useDb();
  const rows = useMemo(() => {
    const m = new Map<string, Events>();
    for (const e of events) m.set(e.org.id, [...(m.get(e.org.id) ?? []), e]);
    return [...m].map(([id, list]) => ({ id, name: db.orgs.get(id)!.name, list }));
  }, [db, events]);
  const cell = (list: Events, type: string) => {
    const announced = list.filter((e) => eventTypes(e).has(type)).length;
    const done = list.filter((e) => eventCoverage(e, type).state === 'documented').length;
    const unknown = list.filter((e) => eventCoverage(e, type).state === 'unknown').length;
    return { announced, done, unknown };
  };
  return (
    <Panel title="Announced and documented testing by organization" note="Each cell counts events: how many announced the test, and how many of those have a report link for at least one product.">
      <DataTable
        label="Testing by organization"
        rows={rows}
        rowKey={(r) => r.id}
        initialSort={{ key: 'org' }}
        empty="No events match."
        columns={[
          { key: 'org', label: 'Organization', sort: (r) => r.name, cell: (r) => <a href={`#/group-buys/${r.id}`}>{r.name}</a> },
          { key: 'events', label: 'Events', num: true, sort: (r) => r.list.length, cell: (r) => r.list.length },
          ...db.ds.testingTypes.map((t) => ({
            key: t.id,
            label: t.abbreviation ?? t.name,
            sort: (r: (typeof rows)[0]) => cell(r.list, t.id).done,
            cell: (r: (typeof rows)[0]) => {
              const c = cell(r.list, t.id);
              return c.unknown === r.list.length ? (
                <Unknown />
              ) : (
                <>
                  {c.announced} announced, {c.done} documented
                  {c.unknown > 0 && <small class="tag">{c.unknown} unknown</small>}
                </>
              );
            },
          })),
        ]}
      />
    </Panel>
  );
}

function ByPeptide({ records }: { records: Records }) {
  const db = useDb();
  const rows = useMemo(() => {
    const m = new Map<string, Records>();
    for (const t of records) if (t.peptideId) m.set(t.peptideId, [...(m.get(t.peptideId) ?? []), t]);
    return [...m].map(([id, list]) => ({ id, name: db.peptides.get(id)?.name ?? id, list }));
  }, [db, records]);
  const documented = (l: Records) => l.filter((t) => recordCoverage(t) === 'documented');
  return (
    <DataTable
      label="Testing by peptide"
      rows={rows}
      rowKey={(r) => r.id}
      initialSort={{ key: 'name' }}
      empty="No testing records name a peptide."
      columns={[
        { key: 'name', label: 'Peptide', sort: (r) => r.name, cell: (r) => <a href={`#/peptides/${r.id}`}>{r.name}</a> },
        { key: 'n', label: 'Testing records', num: true, sort: (r) => r.list.length, cell: (r) => r.list.length },
        { key: 'doc', label: 'With a report link', num: true, sort: (r) => documented(r.list).length, cell: (r) => documented(r.list).length },
        { key: 'types', label: 'Tests documented', cell: (r) => [...new Set(documented(r.list).map((t) => db.types.get(t.testingTypeId)?.name))].join(', ') || <span class="muted">None</span> },
      ]}
    />
  );
}

function Labs({ events, records, selected }: { events: Events; records: Records; selected: string[] }) {
  const db = useDb();
  const info = useMemo(
    () =>
      new Map(
        db.ds.laboratories.map((l) => [
          l.id,
          { events: events.filter((e) => eventLabs(e).has(l.id)).length, records: records.filter((t) => t.laboratoryId === l.id).length, reports: records.filter((t) => t.laboratoryId === l.id && recordCoverage(t) === 'documented').length },
        ]),
      ),
    [db, events, records],
  );
  return (
    <DataTable<Laboratory>
      label="Laboratories"
      rows={db.ds.laboratories.filter((l) => !selected.length || selected.includes(l.id))}
      rowKey={(l) => l.id}
      initialSort={{ key: 'name' }}
      columns={[
        {
          key: 'name',
          label: 'Laboratory',
          sort: (l) => l.name,
          cell: (l) => (
            <>
              <a href={`#/testing?lab=${l.id}`}>{l.name}</a>
              {l.abbreviations.length > 0 && <small class="tag">{l.abbreviations.join(', ')}</small>}
            </>
          ),
        },
        { key: 'country', label: 'Country', sort: (l) => l.country, cell: (l) => l.country ?? <Unknown /> },
        { key: 'site', label: 'Website', cell: (l) => (l.website ? <ExternalLink href={l.website}>{new URL(l.website).hostname}</ExternalLink> : <Unknown />) },
        { key: 'events', label: 'Events', num: true, sort: (l) => info.get(l.id)!.events, cell: (l) => info.get(l.id)!.events },
        { key: 'records', label: 'Testing records', num: true, sort: (l) => info.get(l.id)!.records, cell: (l) => info.get(l.id)!.records },
        { key: 'reports', label: 'With a report link', num: true, sort: (l) => info.get(l.id)!.reports, cell: (l) => info.get(l.id)!.reports },
        { key: 'notes', label: 'Notes', cell: (l) => l.notes ?? '' },
      ]}
    />
  );
}
