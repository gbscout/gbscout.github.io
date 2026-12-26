import { useMemo, useState } from 'preact/hooks';
import { stats } from '../lib/calc.ts';
import { eventLabs, type Db, type EventRow } from '../lib/db.ts';
import { count, days, delay, fee } from '../lib/format.ts';
import { nameKey } from '../lib/text.ts';
import type { GroupBuy } from '../lib/types.ts';
import { setParams } from '../router.ts';
import { useDb } from '../store.ts';
import { DateText, Facts, LinkText, OrgStatus, PageHead, Panel, SourceText, Unknown } from '../ui/base.tsx';
import { Timeline, eventSpanNote } from '../ui/charts.tsx';
import { PriceExplorer, PriceTable } from '../ui/prices.tsx';
import { DataTable, type Column } from '../ui/table.tsx';
import { CoverageMatrix, TestingCaution } from '../ui/testing.tsx';
import { EventTable } from './Events.tsx';

export const orgTimes = (events: EventRow[]) => ({
  close: stats(events.map((e) => e.timeline.closeToCompletion.days)),
  total: stats(events.map((e) => e.timeline.totalTime.days)),
  opening: stats(events.map((e) => e.timeline.openingDelay.days)),
  closing: stats(events.map((e) => e.timeline.closingDelay.days)),
});
export const Days = ({ v }: { v: number | null }) => (v === null ? <Unknown title="No event has both dates recorded." /> : <>{days(Math.round(v * 10) / 10)}</>);

const orgColumns = (db: Db): Column<GroupBuy>[] => {
  const cache = new Map(db.ds.groupBuys.map((g) => [g.id, { events: db.eventsByOrg.get(g.id) ?? [], times: orgTimes(db.eventsByOrg.get(g.id) ?? []) }]));
  const of = (g: GroupBuy) => cache.get(g.id)!;
  return [
    {
      key: 'name',
      label: 'Organization',
      sort: (g) => g.name,
      cell: (g) => (
        <>
          <a href={`#/group-buys/${g.id}`}>{g.name}</a>
          {g.aliases.length > 0 && <small class="tag">{g.aliases.join(', ')}</small>}
        </>
      ),
    },
    { key: 'status', label: 'Status', sort: (g) => g.status, cell: (g) => <OrgStatus org={g} /> },
    { key: 'events', label: 'Events', num: true, sort: (g) => of(g).events.length, cell: (g) => of(g).events.length },
    { key: 'done', detail: true, label: 'Completed', num: true, sort: (g) => of(g).events.filter((e) => e.rec.status === 'Completed').length, cell: (g) => of(g).events.filter((e) => e.rec.status === 'Completed').length },
    { key: 'last', label: 'Latest start', sort: (g) => of(g).events[0]?.start ?? null, cell: (g) => <DateText value={of(g).events[0]?.start ?? null} /> },
    { key: 'median', detail: true, label: 'Median close to completion', num: true, sort: (g) => of(g).times.close.median, cell: (g) => <Days v={of(g).times.close.median} /> },
    { key: 'updated', label: 'Updated', sort: (g) => g.lastUpdated, cell: (g) => <DateText value={g.lastUpdated} /> },
  ];
};

export function GroupBuysPage() {
  const db = useDb();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [archived, setArchived] = useState(false);
  const columns = useMemo(() => orgColumns(db), [db]);
  const rows = useMemo(
    () => db.ds.groupBuys.filter((g) => (archived || !g.archived) && (!status || g.status === status) && (!q || [g.name, ...g.aliases, g.organizer ?? ''].some((n) => nameKey(n).includes(nameKey(q))))),
    [db, q, status, archived],
  );
  const hidden = db.ds.groupBuys.filter((g) => g.archived).length;
  return (
    <>
      <PageHead title="Group buys">Organizations tracked in the database. Order and position do not imply quality or safety.</PageHead>
      <div class="filters">
        <div class="filter-row">
          <label class="field">
            <span class="label">Name, abbreviation or organizer</span>
            <input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
          </label>
          <label class="field">
            <span class="label">Status</span>
            <select value={status} onChange={(e) => setStatus(e.currentTarget.value)}>
              <option value="">Any</option>
              <option>Active</option>
              <option>Inactive</option>
              <option>Unknown</option>
            </select>
          </label>
          {hidden > 0 && (
            <label class="check-field">
              <input type="checkbox" checked={archived} onChange={() => setArchived(!archived)} /> Show {hidden} archived
            </label>
          )}
        </div>
      </div>
      <DataTable label="Group buy organizations" rows={rows} columns={columns} rowKey={(g) => g.id} initialSort={{ key: 'name' }} empty="No organizations match." />
    </>
  );
}

export function GroupBuyPage({ id, params }: { id: string; params: URLSearchParams }) {
  const db = useDb();
  const org = db.orgs.get(id);
  const events = db.eventsByOrg.get(id) ?? [];
  const times = useMemo(() => orgTimes(events), [events]);
  const prices = useMemo(() => events.flatMap((e) => e.prices), [events]);
  const peptides = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of prices) m.set(p.peptide.id, (m.get(p.peptide.id) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).map(([pid]) => db.peptides.get(pid)!);
  }, [prices]);
  if (!org) return <PageHead title="Organization not found" back={['#/group-buys', 'All group buys']} />;
  const peptide = peptides.find((p) => p.id === params.get('peptide')) ?? peptides[0];
  const labs = [...new Set(events.flatMap((e) => [...eventLabs(e)]))].map((l) => db.labs.get(l)).filter((l) => !!l);
  const known = (n: number) => `${n} of ${count(events.length, 'event')}`;
  return (
    <>
      <PageHead
        title={org.name}
        back={['#/group-buys', 'All group buys']}
        actions={
          <a class="btn" href={`#/compare?mode=orgs&id=${org.id}`}>
            Compare
          </a>
        }
      >
        {org.description ?? 'No description recorded.'}
      </PageHead>
      <Panel>
        <Facts
          items={[
            ['Status', <OrgStatus org={org} />],
            ['Also known as', org.aliases.length ? org.aliases.join(', ') : <span class="muted">None recorded</span>],
            ['Organizer', org.organizer ?? <Unknown />],
            ['Website', <LinkText href={org.website} />],
            ['Telegram', <LinkText href={org.telegram} />],
            ['Discord', <LinkText href={org.discord} />],
            ['Added', <DateText value={org.dateAdded} />],
            ['Last updated', <DateText value={org.lastUpdated} />],
            ['Source', <SourceText source={org.sourceReference} verification={org.verification} />],
          ]}
        />
        <Facts
          items={[
            ['Average close to completion', <Days v={times.close.mean} />, known(times.close.count)],
            ['Median close to completion', <Days v={times.close.median} />, known(times.close.count)],
            ['Average open to completion', <Days v={times.total.mean} />, known(times.total.count)],
            ['Median open to completion', <Days v={times.total.median} />, known(times.total.count)],
            ['Median opening delay', times.opening.median === null ? <Unknown /> : delay(times.opening.median), known(times.opening.count)],
            ['Median closing delay', times.closing.median === null ? <Unknown /> : delay(times.closing.median), known(times.closing.count)],
          ]}
        />
        {org.notes && <p class="note">{org.notes}</p>}
      </Panel>
      {events.length > 0 && (
        <Panel title="Event timeline" note="Select an event to open it.">
          <Timeline
            label={`Event timeline for ${org.name}`}
            rows={events.map((e) => {
              const span = { scheduled: [e.rec.scheduledStart, e.rec.scheduledEnd], actual: [e.rec.actualStart, e.rec.actualEnd], completion: e.rec.completionDate } as const;
              const s = { scheduled: [...span.scheduled] as [string | null, string | null], actual: [...span.actual] as [string | null, string | null], completion: span.completion };
              return { id: e.rec.id, label: e.rec.name, href: `#/events/${e.rec.id}`, ...s, note: eventSpanNote(s) };
            })}
          />
        </Panel>
      )}
      <Panel title="Events">
        <EventTable rows={events} hideOrg />
      </Panel>
      <Panel title="Fees by event">
        <DataTable
          label="Fees by event"
          rows={events}
          rowKey={(e) => e.rec.id}
          columns={[
            { key: 'event', label: 'Event', sort: (e) => e.start, cell: (e) => <a href={`#/events/${e.rec.id}`}>{e.rec.name}</a> },
            ...(['shipping', 'admin', 'testing'] as const).map((k) => ({
              key: k,
              label: { shipping: 'Shipping', admin: 'Administration', testing: 'Testing' }[k],
              cell: (e: EventRow) => fee(e.rec[`${k}FeeStructure`], e.rec[`${k}FeeAmount`], e.rec.feeCurrency) ?? <Unknown />,
            })),
          ]}
          empty="No events recorded."
        />
      </Panel>
      {peptide && (
        <>
          <label class="field peptide-pick">
            <span class="label">Peptide listed by this organization</span>
            <select value={peptide.id} onChange={(e) => setParams({ peptide: e.currentTarget.value })}>
              {[...peptides].sort((a, b) => a.name.localeCompare(b.name)).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <PriceExplorer rows={prices.filter((p) => p.peptide === peptide)} params={params} title={`${peptide.name} prices`} />
          <Panel title="All listed prices" note={`${count(peptides.length, 'peptide')} listed across ${count(events.length, 'event')}.`}>
            <PriceTable rows={prices} label="All listed prices" />
          </Panel>
        </>
      )}
      <Panel title="Announced and documented testing" note={labs.length ? `Laboratories used: ${labs.map((l) => l.name).join(', ')}.` : 'No laboratories recorded.'}>
        <TestingCaution />
        <CoverageMatrix db={db} events={events} />
      </Panel>
    </>
  );
}
