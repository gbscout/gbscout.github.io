import { useMemo } from 'preact/hooks';
import { eventCoverage, recordCoverage, type Db, type EventRow } from '../lib/db.ts';
import { totalVials } from '../lib/calc.ts';
import type { TestingRecord } from '../lib/types.ts';
import { CoverageBadge, DateText, EventLink, ExternalLink, Unknown } from './base.tsx';
import { DataTable, type Column } from './table.tsx';

export const TestingCaution = () => (
  <p class="note">
    Announced testing is a promise. A documented result covers only the product, batch and test named in that report. It does not show that other products were tested, or that any product is safe.
  </p>
);

export function TestingTable({ db, rows, label, hideEvent, brief }: { db: Db; rows: TestingRecord[]; label: string; hideEvent?: boolean; brief?: boolean }) {
  const columns = useMemo(() => {
    const cols: (Column<TestingRecord> | false)[] = [
      !hideEvent && {
        key: 'event',
        label: 'Event',
        sort: (t) => db.events.get(t.eventId)?.start ?? null,
        cell: (t) => {
          const e = db.events.get(t.eventId);
          return e ? <EventLink e={e} /> : <Unknown />;
        },
      },
      {
        key: 'peptide',
        label: 'Product tested',
        sort: (t) => (t.peptideId ? (db.peptides.get(t.peptideId)?.name ?? null) : null),
        cell: (t) =>
          t.peptideId ? (
            <a href={`#/peptides/${t.peptideId}`}>
              {db.peptides.get(t.peptideId)?.name} {t.strength !== null && `${t.strength} ${t.strengthUnit}`}
            </a>
          ) : (
            <Unknown>Not specified</Unknown>
          ),
      },
      { key: 'batch', detail: true, label: 'Batch', sort: (t) => t.batch, cell: (t) => t.batch ?? <Unknown /> },
      { key: 'type', label: 'Test', sort: (t) => db.types.get(t.testingTypeId)?.name ?? null, cell: (t) => db.types.get(t.testingTypeId)?.name },
      { key: 'status', label: 'Status', sort: (t) => recordCoverage(t), cell: (t) => <CoverageBadge state={recordCoverage(t)} /> },
      { key: 'lab', label: 'Laboratory', sort: (t) => (t.laboratoryId ? (db.labs.get(t.laboratoryId)?.name ?? null) : null), cell: (t) => (t.laboratoryId ? db.labs.get(t.laboratoryId)?.name : <Unknown />) },
      { key: 'variance', detail: true, label: 'Variance vials', num: true, title: 'Extra vials for this test, on top of the standard one. Announced tests show the announced number.', sort: (t) => t.varianceVials, cell: (t) => t.varianceVials ?? <Unknown /> },
      { key: 'vials', detail: true, label: 'Total vials', num: true, title: 'One standard vial plus the variance vials.', sort: (t) => totalVials(t.varianceVials), cell: (t) => totalVials(t.varianceVials) ?? <Unknown title="The number of variance vials is unknown. A test uses 1 vial by default." /> },
      { key: 'submitted', detail: true, label: 'Submitted', sort: (t) => t.dateSubmitted, cell: (t) => <DateText value={t.dateSubmitted} /> },
      { key: 'published', label: 'Published', sort: (t) => t.dateResultsPublished, cell: (t) => <DateText value={t.dateResultsPublished} /> },
      { key: 'report', label: 'Report', cell: (t) => (t.reportUrl ? <ExternalLink href={t.reportUrl}>{t.isDemo ? 'Demo link' : 'View report'}</ExternalLink> : <Unknown>No link</Unknown>) },
      { key: 'notes', detail: true, wide: true, label: 'Notes', cell: (t) => t.notes && <div class="cell-notes">{t.notes}</div> },
    ];
    return cols.filter((c): c is Column<TestingRecord> => !!c && (!brief || ['event', 'peptide', 'type', 'published', 'report'].includes(c.key)));
  }, [db, hideEvent, brief]);
  return <DataTable label={label} rows={rows} columns={columns} rowKey={(t) => t.id} initialSort={{ key: 'published', desc: true }} empty="No testing records." />;
}

export function CoverageMatrix({ db, events }: { db: Db; events: EventRow[] }) {
  const columns = useMemo<Column<EventRow>[]>(
    () => [
      { key: 'event', label: 'Event', sort: (e) => e.org.name, cell: (e) => <EventLink e={e} /> },
      { key: 'start', detail: true, label: 'Start', sort: (e) => e.start, cell: (e) => <DateText value={e.start} /> },
      ...db.ds.testingTypes.map((t): Column<EventRow> => {
        const order = ['documented', 'reported', 'submitted', 'announced', 'cancelled', 'not-included', 'unknown'];
        return {
          key: t.id,
          label: t.abbreviation ?? t.name,
          title: t.description ?? t.name,
          sort: (e) => order.indexOf(eventCoverage(e, t.id).state),
          cell: (e) => {
            const c = eventCoverage(e, t.id);
            return <CoverageBadge state={c.state} extra={c.documented > 0 ? ` (${c.documented})` : undefined} />;
          },
        };
      }),
    ],
    [db],
  );
  return <DataTable label="Testing coverage by event" rows={events} columns={columns} rowKey={(e) => e.rec.id} initialSort={{ key: 'start', desc: true }} empty="No events match." pageSize={25} />;
}
