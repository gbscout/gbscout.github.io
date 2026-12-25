import { useMemo } from 'preact/hooks';
import { eventCoverage, eventLabs, type EventRow } from '../lib/db.ts';
import { filterEvents } from '../lib/filters.ts';
import { count, days, delay, fee } from '../lib/format.ts';
import { setParams } from '../router.ts';
import { useDb } from '../store.ts';
import { Completion, CoverageBadge, DateText, EventLink, EventStatus, Facts, PageHead, Panel, Segmented, SourceText, Unknown, eventLabel } from '../ui/base.tsx';
import { Timeline, eventSpanNote, type Span } from '../ui/charts.tsx';
import { FilterBar, useFilters } from '../ui/filters.tsx';
import { KitsInput, PriceTable, kitsOf } from '../ui/prices.tsx';
import { DataTable, type Column } from '../ui/table.tsx';
import { TestingCaution, TestingTable } from '../ui/testing.tsx';

const span = (e: EventRow, label: string): Span => {
  const s = { scheduled: [e.rec.scheduledStart, e.rec.scheduledEnd] as Span['scheduled'], actual: [e.rec.actualStart, e.rec.actualEnd] as Span['actual'], completion: e.rec.completionDate };
  return { id: e.rec.id, label, href: `#/events/${e.rec.id}`, ...s, note: eventSpanNote(s) };
};

export function EventTable({ rows, hideOrg }: { rows: EventRow[]; hideOrg?: boolean }) {
  const db = useDb();
  const columns = useMemo(() => {
    const cols: (Column<EventRow> | false)[] = [
      { key: 'name', label: 'Event', sort: (e) => (hideOrg ? e.rec.name : eventLabel(e)), cell: (e) => <EventLink e={e} org={!hideOrg} /> },
      { key: 'status', label: 'Status', sort: (e) => e.rec.status, cell: (e) => <EventStatus status={e.rec.status} /> },
      { key: 'sched', label: 'Scheduled start', sort: (e) => e.rec.scheduledStart, cell: (e) => <DateText value={e.rec.scheduledStart} /> },
      { key: 'start', label: 'Actual start', sort: (e) => e.rec.actualStart, cell: (e) => <DateText value={e.rec.actualStart} /> },
      { key: 'schedEnd', label: 'Scheduled end', sort: (e) => e.rec.scheduledEnd, cell: (e) => <DateText value={e.rec.scheduledEnd} /> },
      { key: 'end', label: 'Actual end', sort: (e) => e.rec.actualEnd, cell: (e) => <DateText value={e.rec.actualEnd} /> },
      { key: 'done', label: 'Completed', sort: (e) => e.rec.completionDate, cell: (e) => <Completion e={e} /> },
      { key: 'days', label: 'Close to completion', num: true, sort: (e) => e.timeline.closeToCompletion.days, cell: (e) => (e.timeline.closeToCompletion.days === null ? <Unknown title={`Missing: ${e.timeline.closeToCompletion.missing.join(', ')}`} /> : days(e.timeline.closeToCompletion.days)) },
      { key: 'prices', label: 'Prices', num: true, sort: (e) => e.prices.length, cell: (e) => e.prices.length },
      {
        key: 'testing',
        label: 'Testing announced',
        cell: (e) => (e.rec.testingCovered === null ? <Unknown /> : e.rec.testingCovered.length ? e.rec.testingCovered.map((t) => db.types.get(t)?.abbreviation ?? db.types.get(t)?.name).join(', ') : 'None'),
      },
    ];
    return cols.filter((c): c is Column<EventRow> => !!c);
  }, [db, hideOrg]);
  return <DataTable label="Events" rows={rows} columns={columns} rowKey={(e) => e.rec.id} initialSort={{ key: 'sched', desc: true }} empty="No events match." />;
}

export function EventsPage({ params }: { params: URLSearchParams }) {
  const db = useDb();
  const f = useFilters(params);
  const rows = useMemo(() => filterEvents(db.events.values(), f), [db, f]);
  const view = params.get('view') === 'timeline' ? 'timeline' : 'table';
  const recent = useMemo(() => [...rows].sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '')).slice(0, 60), [rows]);
  return (
    <>
      <PageHead title="Events" actions={<Segmented label="View" value={view} options={[['table', 'Table'], ['timeline', 'Timeline']]} onChange={(v) => setParams({ view: v === 'table' ? null : v })} />}>
        Every recorded event, with scheduled and actual dates kept apart.
      </PageHead>
      <FilterBar db={db} f={f} dateLabel="Start date" main={['q', 'org', 'status', 'from', 'type']} more={['event', 'peptide', 'strength', 'price', 'ppm', 'currency', 'lab', 'testStatus', 'shipping', 'admin', 'testing']} />
      <p class="result-count" role="status">
        {count(rows.length, 'event')}
      </p>
      {view === 'table' ? (
        <EventTable rows={rows} />
      ) : (
        <Panel note={rows.length > recent.length ? `Showing the ${recent.length} most recent. Filter to narrow the list.` : undefined} title="Timeline">
          <Timeline label="Event timeline" rows={recent.map((e) => span(e, eventLabel(e)))} />
        </Panel>
      )}
    </>
  );
}

export function EventPage({ id, params }: { id: string; params: URLSearchParams }) {
  const db = useDb();
  const e = db.events.get(id);
  if (!e) return <PageHead title="Event not found" back={['#/events', 'All events']} />;
  const r = e.rec;
  const kits = kitsOf(params);
  const history = e.prices.length - e.prices.filter((p) => p.current).length;
  const showAll = params.get('prices') === 'all';
  const labs = [...eventLabs(e)].map((l) => db.labs.get(l)?.name ?? l);
  const steps: [string, string | null, string | null][] = [
    ['Opening', r.scheduledStart, r.actualStart],
    ['Closing', r.scheduledEnd, r.actualEnd],
  ];
  const t = e.timeline;
  return (
    <>
      <PageHead
        title={r.name}
        back={[`#/group-buys/${e.org.id}`, e.org.name]}
        actions={
          <a class="btn" href={`#/compare?mode=events&id=${r.id}`}>
            Compare
          </a>
        }
      >
        <EventStatus status={r.status} /> <span class="muted">Updated</span> <DateText value={r.lastUpdated} />
      </PageHead>
      <Panel title="Timeline">
        <div class="steps">
          {steps.map(([label, planned, actual]) => {
            const d = label === 'Opening' ? t.openingDelay : t.closingDelay;
            return (
              <div key={label} class={actual ? 'done' : ''}>
                <h3>{label}</h3>
                <p>
                  Scheduled <DateText value={planned} />
                </p>
                <p>
                  Actual <DateText value={actual} />
                </p>
                <small>{d.days === null ? 'Delay cannot be calculated' : delay(d.days)}</small>
              </div>
            );
          })}
          <div class={r.completionDate ? 'done' : ''}>
            <h3>Completion</h3>
            <p>
              Fulfilled <Completion e={e} />
            </p>
            <small>{t.closeToCompletion.days === null ? '' : `${days(t.closeToCompletion.days)} after closing`}</small>
          </div>
        </div>
        <Timeline label={`Timeline for ${r.name}`} rows={[{ ...span(e, r.name), href: undefined }]} />
        <Facts items={Object.values(t).map((m) => [m.label, m.days === null ? <Unknown>Not available</Unknown> : m.key.endsWith('Delay') ? delay(m.days) : days(m.days), m.days === null ? `Missing ${m.missing.join(' and ')}` : undefined])} />
      </Panel>
      <div class="grid-2">
        <Panel title="Fees" note="Charged separately from product prices unless marked as included.">
          <Facts
            items={(['shipping', 'admin', 'testing'] as const).map((k) => [
              { shipping: 'Shipping', admin: 'Administration', testing: 'Testing' }[k],
              fee(r[`${k}FeeStructure`], r[`${k}FeeAmount`], r.feeCurrency) ?? <Unknown />,
            ])}
          />
        </Panel>
        <Panel title="Notes and sources">
          <Facts items={[['Source', <SourceText source={r.sourceReference} verification={r.verification} />]]} />
          <p class="note">{r.notes ?? 'No notes recorded.'}</p>
        </Panel>
      </div>
      <Panel
        title="Peptide prices"
        note="Prices are nominal and use the labeled strength."
        actions={
          <>
            {history > 0 && (
              <label class="check-field">
                <input type="checkbox" checked={showAll} onChange={() => setParams({ prices: showAll ? null : 'all' })} /> Show {count(history, 'earlier record')}
              </label>
            )}
            <KitsInput kits={kits} />
          </>
        }
      >
        <PriceTable rows={showAll ? e.prices : e.prices.filter((p) => p.current)} label="Peptide prices" hide={['event']} fees kits={kits} />
      </Panel>
      <Panel title="Testing" note={r.laboratoryIds === null && !labs.length ? 'Laboratories: unknown.' : `Laboratories: ${labs.join(', ') || 'none'}.`}>
        <TestingCaution />
        <Facts
          items={db.ds.testingTypes.map((ty) => {
            const c = eventCoverage(e, ty.id);
            return [ty.name, <CoverageBadge state={c.state} />, c.documented ? `${count(c.documented, 'report')} linked` : undefined];
          })}
        />
        <TestingTable db={db} rows={e.tests} label="Testing records" hideEvent />
      </Panel>
    </>
  );
}
