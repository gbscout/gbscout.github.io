import { useMemo, useState } from 'preact/hooks';
import { stats } from '../lib/calc.ts';
import { eventCoverage } from '../lib/db.ts';
import { count } from '../lib/format.ts';
import { useDb } from '../store.ts';
import { DateText, EventLink, EventStatus, PageHead, Panel } from '../ui/base.tsx';
import { Columns, SplitBars, periodKey, periodsBetween } from '../ui/charts.tsx';
import { PriceExplorer } from '../ui/prices.tsx';
import { TestingTable } from '../ui/testing.tsx';
import { useRoute } from '../router.ts';

export const COVERAGE_PARTS = [
  { name: 'Results documented', color: 'var(--cov-documented)' },
  { name: 'Announced or in progress, not documented', color: 'var(--cov-announced)' },
  { name: 'Not included', color: 'var(--cov-none)' },
  { name: 'Unknown', color: 'var(--cov-unknown)' },
];
const PART: Record<string, number> = { documented: 0, reported: 1, submitted: 1, announced: 1, cancelled: 2, 'not-included': 2, unknown: 3 };

export function Dashboard() {
  const db = useDb();
  const { params } = useRoute();
  const events = useMemo(() => [...db.events.values()], [db]);
  const byCount = useMemo(() => [...db.pricesByPeptide].sort((a, b) => b[1].length - a[1].length).map(([id]) => db.peptides.get(id)!), [db]);
  const [pick, setPick] = useState<string | null>(null);
  const peptide = byCount.find((p) => p.id === pick) ?? byCount[0];
  const completed = events.filter((e) => e.rec.status === 'Completed');
  const closeTimes = useMemo(() => stats(events.map((e) => e.timeline.closeToCompletion.days)), [events]);
  const activity = useMemo(() => {
    const periods = periodsBetween(events.map((e) => e.start), 'month');
    const n = new Map<string, number>();
    for (const e of events) if (e.start) n.set(periodKey(e.start, 'month'), (n.get(periodKey(e.start, 'month')) ?? 0) + 1);
    return { periods: periods.map((p) => p.label), values: periods.map((p) => [n.get(p.key) ?? 0]) };
  }, [events]);
  const coverage = useMemo(
    () =>
      db.ds.testingTypes.map((t) => {
        const values = [0, 0, 0, 0];
        for (const e of events) values[PART[eventCoverage(e, t.id).state]]++;
        return { name: t.name, href: `#/testing?type=${t.id}`, values };
      }),
    [db, events],
  );
  const recentEvents = useMemo(() => [...events].sort((a, b) => (b.rec.lastUpdated ?? '').localeCompare(a.rec.lastUpdated ?? '')).slice(0, 8), [events]);
  const recentTests = useMemo(
    () =>
      db.ds.testingRecords
        .filter((t) => t.status === 'Results Published' && t.dateResultsPublished)
        .sort((a, b) => b.dateResultsPublished!.localeCompare(a.dateResultsPublished!))
        .slice(0, 8),
    [db],
  );
  const undated = events.filter((e) => !e.start).length;
  const n = (v: number) => v.toLocaleString('en-US');
  return (
    <>
      <PageHead title="Dashboard">Recorded group buy events, prices and testing, calculated from the published data files.</PageHead>
      <dl class="tiles">
        {(
          [
            ['Group buy organizations', n(db.orgs.size), '#/group-buys'],
            ['Events recorded', n(events.length), '#/events'],
            ['Events completed', n(completed.length), '#/events?status=Completed'],
            ['Pricing records', n(db.prices.length), '#/prices'],
            ['Peptides', n(db.peptides.size), '#/peptides'],
            ['Median days, closing to completion', closeTimes.median === null ? 'Unknown' : n(Math.round(closeTimes.median)), '#/methodology'],
          ] as const
        ).map(([label, value, href]) => (
          <a key={label} href={href}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </a>
        ))}
      </dl>
      {peptide && (
        <>
          <label class="field peptide-pick">
            <span class="label">Peptide</span>
            <select value={peptide.id} onChange={(e) => setPick(e.currentTarget.value)}>
              {[...byCount].sort((a, b) => a.name.localeCompare(b.name)).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <PriceExplorer rows={db.pricesByPeptide.get(peptide.id)!} params={params} title={`${peptide.name} price trend`} />
        </>
      )}
      {!events.length && (
        <Panel title="No events recorded yet">
          <p>
            Add organizations, events and prices in <a href="#/manage/records">Data Management</a>, then publish the files.
          </p>
        </Panel>
      )}
      <div class="grid-2">
        <Panel title="Events started per month" note={undated ? `${count(undated, 'event')} without a start date left out.` : 'By actual start date, or scheduled start when the actual date is unknown.'}>
          <Columns label="Events started per month" periods={activity.periods} stacks={[{ name: 'events', color: 'var(--series-1)' }]} values={activity.values} />
        </Panel>
        <Panel title="Testing coverage" note={`Share of ${count(events.length, 'event')}. The number is events with a documented result for at least one product.`}>
          <SplitBars rows={coverage} parts={COVERAGE_PARTS} />
        </Panel>
      </div>
      <div class="grid-2">
        <Panel title="Recently updated events" actions={<a href="#/events">All events</a>}>
          <ul class="rows">
            {recentEvents.map((e) => (
              <li key={e.rec.id}>
                <EventLink e={e} />
                <EventStatus status={e.rec.status} />
                <DateText value={e.rec.lastUpdated} />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Recently published test results" actions={<a href="#/testing?view=records&testStatus=Results+Published">All results</a>}>
          <TestingTable db={db} rows={recentTests} label="Recently published test results" brief />
        </Panel>
      </div>
    </>
  );
}
