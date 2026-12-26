import { useMemo } from 'preact/hooks';
import { eventCoverage, eventLabs, type EventRow } from '../lib/db.ts';
import { filterEvents } from '../lib/filters.ts';
import { announcedVials, count, days, delay, fee } from '../lib/format.ts';
import { setParams } from '../router.ts';
import { useDb } from '../store.ts';
import { Completion, CoverageBadge, DateText, EventLink, EventStatus, Facts, LinkText, PageHead, Panel, Segmented, SourceText, Unknown, eventLabel } from '../ui/base.tsx';
import { Timeline, eventSpanNote, type Span } from '../ui/charts.tsx';
import { FilterBar, useFilters } from '../ui/filters.tsx';
import { PriceTable, TableKitsInput, kitsOf } from '../ui/prices.tsx';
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
      { key: 'start', detail: true, label: 'Actual start', sort: (e) => e.rec.actualStart, cell: (e) => <DateText value={e.rec.actualStart} /> },
      { key: 'schedEnd', label: 'Scheduled end', sort: (e) => e.rec.scheduledEnd, cell: (e) => <DateText value={e.rec.scheduledEnd} /> },
      { key: 'end', detail: true, label: 'Actual end', sort: (e) => e.rec.actualEnd, cell: (e) => <DateText value={e.rec.actualEnd} /> },
      { key: 'done', label: 'Completed', sort: (e) => e.rec.completionDate, cell: (e) => <Completion e={e} /> },
      { key: 'days', detail: true, label: 'Close to completion', num: true, sort: (e) => e.timeline.closeToCompletion.days, cell: (e) => (e.timeline.closeToCompletion.days === null ? <Unknown title={`Missing: ${e.timeline.closeToCompletion.missing.join(', ')}`} /> : days(e.timeline.closeToCompletion.days)) },
      { key: 'prices', label: 'Prices', num: true, sort: (e) => e.prices.length, cell: (e) => e.prices.length },
      {
        key: 'testing',
        wide: true,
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
      <FilterBar db={db} f={f} dateLabel="Start date" main={['q', 'org', 'status', 'from', 'lab', 'type']} more={['event', 'peptide', 'strength', 'vendor', 'guarantee', 'price', 'ppm', 'currency', 'testStatus', 'shipping', 'admin', 'testing']} />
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
  const stages: [string, string | null, string | null][] = [
    ['Opening', r.scheduledStart, r.actualStart],
    ['Closing', r.scheduledEnd, r.actualEnd],
  ];
  const t = e.timeline;
  const figures = Object.values(t);
  const known = figures.filter((m) => m.days !== null);
  const missing = figures.filter((m) => m.days === null);
  const dated = [r.scheduledStart, r.scheduledEnd, r.actualStart, r.actualEnd, r.completionDate].some(Boolean);
  const steps = (
    <div class="steps">
      {stages.map(([label, planned, actual]) => {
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
  );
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
        <div>
          {r.actualEnd ? 'Closed' : 'Scheduled to close'} <DateText value={r.actualEnd ?? r.scheduledEnd} />
        </div>
      </PageHead>
      <Panel
        title="Peptide prices"
        note="Prices are nominal and use the labeled strength. Guarantees are what the vendor promises, not test results."
        actions={
          <>
            {history > 0 && (
              <label class="check-field">
                <input type="checkbox" checked={showAll} onChange={() => setParams({ prices: showAll ? null : 'all' })} /> Show {count(history, 'earlier record')}
              </label>
            )}
            <TableKitsInput kits={kits} />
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
            const vials = r.announcedVarianceVials?.[ty.id];
            const notes = [
              c.documented > 0 && `${count(c.documented, 'report')} linked`,
              r.testingCovered?.includes(ty.id) && announcedVials(vials),
            ].filter(Boolean);
            return [ty.name, <CoverageBadge state={c.state} />, notes.join(', ') || undefined];
          })}
        />
        <TestingTable db={db} rows={e.tests} label="Testing records" hideEvent />
      </Panel>
      <Panel title="Timeline">
        {dated ? (
          <>
            {steps}
            <Timeline label={`Timeline for ${r.name}`} rows={[{ ...span(e, r.name), href: undefined }]} />
          </>
        ) : (
          <p>No dates are recorded for this event.</p>
        )}
        {known.length > 0 && <Facts items={known.map((m) => [m.label, m.key.endsWith('Delay') ? delay(m.days!) : days(m.days!)])} />}
        {missing.length > 0 && (
          <details class="more-facts">
            <summary>{count(missing.length, 'timeline figure')} cannot be calculated, because dates are missing</summary>
            <Facts items={missing.map((m) => [m.label, <Unknown>Not available</Unknown>, `Missing ${m.missing.join(' and ')}`])} />
          </details>
        )}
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
          <Facts items={[['Link', <LinkText href={r.link} />], ['Source', <SourceText source={r.sourceReference} verification={r.verification} />]]} />
          <p class="note">{r.notes ?? 'No notes recorded.'}</p>
        </Panel>
      </div>
      {r.flyers.length > 0 && (
        <Panel title={r.flyers.length > 1 ? 'Flyers' : 'Flyer'} note="Published by the organizer and kept as a source. Select an image to see it full size.">
          <div class="flyers">
            {r.flyers.map((file, i) => (
              <a key={file} href={`data/flyers/${file}`} target="_blank" rel="noopener">
                <img src={`data/flyers/${file}`} alt={`Flyer ${r.flyers.length > 1 ? `${i + 1} of ${r.flyers.length} ` : ''}for ${e.org.name}, ${r.name}`} loading="lazy" />
              </a>
            ))}
          </div>
        </Panel>
      )}
    </>
  );
}
